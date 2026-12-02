<?php
// Small isolated harness for plugin behavior, not WordPress integration.
define('ABSPATH', __DIR__);
function add_shortcode($name,$fn) { $GLOBALS['shortcode'] = $fn; }
function shortcode_atts($defaults,$atts,$name) {return array_merge($defaults, array_intersect_key($atts,$defaults));}
function esc_html($x) {return htmlspecialchars($x, ENT_QUOTES, 'UTF-8');}
require $argv[1];
$out=call_user_func($GLOBALS['shortcode'],array('label'=>'<script>alert(1)</script>'));
if (strpos($out,'<script>')!==false || strpos($out,'&lt;script&gt;')===false) {exit(1);} echo "Shortcode output escaping passed\n";
