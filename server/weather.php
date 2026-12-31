<?php
// Open-Meteo (free, no key) helpers.

function weather_code_text($code)
{
    $map = array(
        0 => 'Clear', 1 => 'Mostly clear', 2 => 'Partly cloudy', 3 => 'Overcast',
        45 => 'Fog', 48 => 'Freezing fog', 51 => 'Light drizzle', 53 => 'Drizzle', 55 => 'Heavy drizzle',
        56 => 'Freezing drizzle', 57 => 'Freezing drizzle', 61 => 'Light rain', 63 => 'Rain', 65 => 'Heavy rain',
        66 => 'Freezing rain', 67 => 'Freezing rain', 71 => 'Light snow', 73 => 'Snow', 75 => 'Heavy snow', 77 => 'Snow grains',
        80 => 'Rain showers', 81 => 'Rain showers', 82 => 'Violent showers', 85 => 'Snow showers', 86 => 'Snow showers',
        95 => 'Thunderstorm', 96 => 'Thunderstorm, hail', 99 => 'Thunderstorm, hail',
    );
    $code = (int) $code;
    return isset($map[$code]) ? $map[$code] : 'Unknown';
}

// Hourly entries from the current local hour onward (Open-Meteo times are local "YYYY-MM-DDTHH:MM").
// Feeds the expanded view's "Next 24 hours" strip; a few extra hours cover the 10-minute cache.
function weather_upcoming_hours($f, $count = 27)
{
    $out = array();
    if (empty($f['hourly']['time'])) {
        return $out;
    }
    $now = isset($f['current']['time']) ? substr($f['current']['time'], 0, 13) : '';
    foreach ($f['hourly']['time'] as $i => $t) {
        if ($now !== '' && substr($t, 0, 13) < $now) {
            continue;
        }
        $out[] = array(
            'time' => $t,
            'hour' => (int) substr($t, 11, 2),
            'temp' => $f['hourly']['temperature_2m'][$i],
            'code' => $f['hourly']['weather_code'][$i],
            'text' => weather_code_text($f['hourly']['weather_code'][$i]),
            'precip' => isset($f['hourly']['precipitation_probability'][$i]) ? $f['hourly']['precipitation_probability'][$i] : null,
            'rain' => isset($f['hourly']['precipitation'][$i]) ? $f['hourly']['precipitation'][$i] : null,
        );
        if (count($out) >= $count) {
            break;
        }
    }
    return $out;
}

function weather_fetch($city, $unit)
{
    $geo = dh_http_get_json('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' . rawurlencode($city));
    if (empty($geo['results'][0])) {
        throw new Exception('city not found: ' . $city);
    }
    $loc = $geo['results'][0];
    $q = http_build_query(array(
        'latitude' => $loc['latitude'],
        'longitude' => $loc['longitude'],
        'current' => 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation',
        'daily' => 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,precipitation_hours,sunrise,sunset',
        'hourly' => 'temperature_2m,weather_code,precipitation_probability,precipitation',
        'timezone' => 'auto',
        'forecast_days' => 7, // compact card shows 3 days, the expanded view all 7
        'temperature_unit' => $unit === 'c' ? 'celsius' : 'fahrenheit',
        'wind_speed_unit' => $unit === 'c' ? 'kmh' : 'mph',
        'precipitation_unit' => $unit === 'c' ? 'mm' : 'inch',
    ));
    $f = dh_http_get_json('https://api.open-meteo.com/v1/forecast?' . $q);
    $days = array();
    foreach ($f['daily']['time'] as $i => $date) {
        $days[] = array(
            'date' => $date,
            'hi' => $f['daily']['temperature_2m_max'][$i],
            'lo' => $f['daily']['temperature_2m_min'][$i],
            'code' => $f['daily']['weather_code'][$i],
            'text' => weather_code_text($f['daily']['weather_code'][$i]),
            'precip' => $f['daily']['precipitation_probability_max'][$i],
            'rain' => isset($f['daily']['precipitation_sum'][$i]) ? $f['daily']['precipitation_sum'][$i] : null,
            'rainHours' => isset($f['daily']['precipitation_hours'][$i]) ? $f['daily']['precipitation_hours'][$i] : null,
        );
    }
    $hourly = weather_upcoming_hours($f);
    foreach ($days as $i => $d) {
        $days[$i]['sunrise'] = isset($f['daily']['sunrise'][$i]) ? substr($f['daily']['sunrise'][$i], 11, 5) : null;
        $days[$i]['sunset'] = isset($f['daily']['sunset'][$i]) ? substr($f['daily']['sunset'][$i], 11, 5) : null;
    }

    return array(
        'ok' => true,
        'hourly' => $hourly,
        'location' => array(
            'name' => $loc['name'],
            'region' => isset($loc['admin1']) ? $loc['admin1'] : '',
            'country' => isset($loc['country']) ? $loc['country'] : '',
            'countryCode' => isset($loc['country_code']) ? $loc['country_code'] : '',
            // GeoNames id: lets the page deep-link to external forecast sites.
            'id' => isset($loc['id']) ? $loc['id'] : null,
            'lat' => $loc['latitude'],
            'lon' => $loc['longitude'],
            'timezone' => isset($f['timezone']) ? $f['timezone'] : '',
        ),
        'units' => array('temp' => $unit === 'c' ? '°C' : '°F', 'wind' => $unit === 'c' ? 'km/h' : 'mph', 'rain' => $unit === 'c' ? 'mm' : 'in'),
        'current' => array(
            'temp' => $f['current']['temperature_2m'],
            'feels' => $f['current']['apparent_temperature'],
            'code' => $f['current']['weather_code'],
            'text' => weather_code_text($f['current']['weather_code']),
            'wind' => $f['current']['wind_speed_10m'],
            'rain' => isset($f['current']['precipitation']) ? $f['current']['precipitation'] : null,
        ),
        'days' => $days,
    );
}
