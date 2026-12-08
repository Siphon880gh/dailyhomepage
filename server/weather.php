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
        'current' => 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
        'daily' => 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
        'timezone' => 'auto',
        'forecast_days' => 3,
        'temperature_unit' => $unit === 'c' ? 'celsius' : 'fahrenheit',
        'wind_speed_unit' => $unit === 'c' ? 'kmh' : 'mph',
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
        );
    }
    return array(
        'ok' => true,
        'location' => array('name' => $loc['name'], 'region' => isset($loc['admin1']) ? $loc['admin1'] : '', 'country' => isset($loc['country']) ? $loc['country'] : ''),
        'units' => array('temp' => $unit === 'c' ? '°C' : '°F', 'wind' => $unit === 'c' ? 'km/h' : 'mph'),
        'current' => array(
            'temp' => $f['current']['temperature_2m'],
            'feels' => $f['current']['apparent_temperature'],
            'code' => $f['current']['weather_code'],
            'text' => weather_code_text($f['current']['weather_code']),
            'wind' => $f['current']['wind_speed_10m'],
        ),
        'days' => $days,
    );
}
