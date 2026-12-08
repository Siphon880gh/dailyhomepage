<?php
// Copy to config.php (gitignored) and fill in what you need.
// Every value is optional; missing values fall back to the defaults shown here.
return array(
    // Free key from https://finnhub.io/register (stocks module). Empty = "add key" state.
    'finnhub_key' => '',
    // Chrome history SQLite file. Change "Default" to "Profile 1" etc. for another profile.
    'chrome_history_path' => getenv('HOME') . '/Library/Application Support/Google/Chrome/Default/History',
    // Google News RSS edition.
    'news_hl' => 'en-US',
    'news_gl' => 'US',
    'news_ceid' => 'US:en',
);
