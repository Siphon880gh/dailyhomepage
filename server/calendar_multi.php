<?php
// Multiple calendars: normalize the requested list, fetch the iCal files in parallel (per-URL cache),
// and merge each calendar's days into one day list, tagging events with their calendar id. PHP 7.4.

define('CAL_MAX_CALENDARS', 10);

// POST body -> list of array('id' => string, 'url' => string). Supports the new `calendars`
// list and the old single `url`. Returns array('error' => 'too_many') above the cap.
// null means "no list sent" (use the single-url / .env path).
function calendar_request_list($body)
{
    if (!is_array($body) || !isset($body['calendars']) || !is_array($body['calendars'])) {
        return null;
    }
    if (count($body['calendars']) > CAL_MAX_CALENDARS) {
        return array('error' => 'too_many');
    }
    $out = array();
    foreach ($body['calendars'] as $i => $c) {
        if (is_string($c)) {
            $out[] = array('id' => (string) $i, 'url' => trim($c));
        } elseif (is_array($c) && isset($c['url']) && is_string($c['url'])) {
            $id = isset($c['id']) && (is_string($c['id']) || is_int($c['id'])) ? (string) $c['id'] : (string) $i;
            $out[] = array('id' => substr($id, 0, 64), 'url' => trim($c['url']));
        }
    }
    return $out;
}

function cal_cache_file($key)
{
    return dh_cache_dir() . '/' . sha1($key) . '.json';
}

function cal_cache_read($key)
{
    $f = cal_cache_file($key);
    $c = is_file($f) ? json_decode(@file_get_contents($f), true) : null;
    return is_array($c) && isset($c['t']) ? $c : null;
}

function cal_cache_write($key, $data)
{
    $data['fetchedAt'] = time() * 1000;
    @file_put_contents(cal_cache_file($key), json_encode(array('t' => time(), 'data' => $data)));
}

// Fetch several iCal URLs in parallel. Returns bodies keyed like $urls, or an error string keyed the same.
function calendar_fetch_parallel($urls, $timeout = 10)
{
    $out = array();
    $handles = array();
    $mh = function_exists('curl_multi_init') ? curl_multi_init() : null;
    foreach ($urls as $k => $url) {
        $ch = curl_init($url);
        curl_setopt_array($ch, array(
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_USERAGENT => 'DailyHomepage/1.0 (+localhost)',
            CURLOPT_HTTPHEADER => array('Accept: text/calendar, */*'),
        ));
        $handles[$k] = $ch;
        if ($mh) {
            curl_multi_add_handle($mh, $ch);
        }
    }
    if ($mh) {
        do {
            $status = curl_multi_exec($mh, $running);
            if ($running) {
                curl_multi_select($mh, 0.2);
            }
        } while ($running && $status === CURLM_OK);
    }
    foreach ($handles as $k => $ch) {
        $body = $mh ? curl_multi_getcontent($ch) : curl_exec($ch);
        $err = curl_error($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if ($mh) {
            curl_multi_remove_handle($mh, $ch);
        }
        curl_close($ch);
        if ($body === false || $body === null || $err !== '') {
            $out[$k] = array('error' => 'network error: ' . $err);
        } elseif ($code < 200 || $code >= 300) {
            $out[$k] = array('error' => 'upstream HTTP ' . $code);
        } elseif (stripos($body, 'BEGIN:VCALENDAR') === false) {
            $out[$k] = array('error' => 'the calendar address did not return an iCal file');
        } else {
            $out[$k] = array('ics' => $body);
        }
    }
    if ($mh) {
        curl_multi_close($mh);
    }
    return $out;
}

// Load each calendar's parsed days (cached per URL + window for 300s, stale copy used if a refresh fails).
// $list: array of array('id','url'). Returns array of array('id','ok','days'?,'error'?,'stale'?).
function calendar_load_many($list, $today, $rangeStart, $rangeEnd, $bypass = false)
{
    $rangeKey = $rangeStart !== null ? '|' . $rangeStart . '..' . $rangeEnd : '';
    $results = array();
    $toFetch = array();
    foreach ($list as $i => $c) {
        if (!calendar_url_allowed($c['url'])) {
            $results[$i] = array('id' => $c['id'], 'ok' => false, 'error' => 'invalid_url');
            continue;
        }
        $key = 'calendar|' . sha1($c['url']) . '|' . $today . $rangeKey;
        $cached = cal_cache_read($key);
        if (!$bypass && $cached && time() - $cached['t'] < 300) {
            $results[$i] = array('id' => $c['id'], 'ok' => true, 'days' => $cached['data']['days']);
            continue;
        }
        $toFetch[$i] = $key;
    }
    $urls = array();
    foreach ($toFetch as $i => $key) {
        $urls[$i] = $list[$i]['url'];
    }
    $fetched = calendar_fetch_parallel($urls);
    foreach ($toFetch as $i => $key) {
        $f = $fetched[$i];
        if (isset($f['ics'])) {
            try {
                $days = calendar_days($f['ics'], $today, $rangeStart, $rangeEnd);
                cal_cache_write($key, array('days' => $days));
                $results[$i] = array('id' => $list[$i]['id'], 'ok' => true, 'days' => $days);
                continue;
            } catch (Exception $e) {
                $f = array('error' => $e->getMessage());
            }
        }
        $cached = cal_cache_read($key);
        if ($cached && isset($cached['data']['days'])) {
            $results[$i] = array('id' => $list[$i]['id'], 'ok' => true, 'days' => $cached['data']['days'], 'stale' => true, 'error' => $f['error']);
        } else {
            $results[$i] = array('id' => $list[$i]['id'], 'ok' => false, 'error' => $f['error']);
        }
    }
    ksort($results);
    return array_values($results);
}

// Merge per-calendar day lists into one; each event gets 'calendarId'. Same-day ordering:
// all-day first, then by start time, then title.
function calendar_merge_days($perCalendar)
{
    $merged = array();
    $index = array();
    foreach ($perCalendar as $cal) {
        if (empty($cal['ok']) || empty($cal['days'])) {
            continue;
        }
        foreach ($cal['days'] as $day) {
            if (!isset($index[$day['date']])) {
                $index[$day['date']] = count($merged);
                $merged[] = array('date' => $day['date'], 'label' => $day['label'], 'weekday' => $day['weekday'], 'events' => array());
            }
            $k = $index[$day['date']];
            foreach ($day['events'] as $ev) {
                $ev['calendarId'] = $cal['id'];
                $merged[$k]['events'][] = $ev;
            }
        }
    }
    foreach ($merged as &$day) {
        usort($day['events'], function ($a, $b) {
            if ($a['allDay'] !== $b['allDay']) {
                return $a['allDay'] ? -1 : 1;
            }
            $as = $a['start'] === null ? '' : $a['start'];
            $bs = $b['start'] === null ? '' : $b['start'];
            if ($as !== $bs) {
                return strcmp($as, $bs);
            }
            return strcasecmp($a['title'], $b['title']);
        });
    }
    unset($day);
    return $merged;
}

// Per-calendar status without the day data.
function calendar_status_list($results)
{
    $out = array();
    foreach ($results as $r) {
        $s = array('id' => $r['id'], 'ok' => !empty($r['ok']));
        if (isset($r['error'])) {
            $s['error'] = $r['error'];
        }
        if (!empty($r['stale'])) {
            $s['stale'] = true;
        }
        $out[] = $s;
    }
    return $out;
}
