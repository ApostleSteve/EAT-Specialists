<?php
if (!defined('ABSPATH')) { exit; }
add_action('wp_enqueue_scripts', function () { wp_enqueue_style('ea-pilot-theme', get_stylesheet_uri(), array(), '1.0.0'); });
add_action('after_setup_theme', function () { add_theme_support('title-tag'); });
