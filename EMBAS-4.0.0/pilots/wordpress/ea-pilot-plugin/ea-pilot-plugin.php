<?php
/*
Plugin Name: EA Pilot Status
Author: EasyAccess Technologies Ltd
Version: 1.0.0
*/
if (!defined('ABSPATH')) { exit; }
function ea_pilot_status_shortcode($atts = array()) {
    $atts = shortcode_atts(array('label' => 'Ready'), $atts, 'ea_status');
    return '<span class="ea-status">' . esc_html($atts['label']) . '</span>';
}
add_shortcode('ea_status', 'ea_pilot_status_shortcode');
