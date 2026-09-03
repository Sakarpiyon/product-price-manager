<?php
if ( ! defined('WP_CLI') || ! WP_CLI ) { exit; }
wp_set_current_user(1);
$service = new \ProductPriceManager\WooCommerce\BrandEvidence();
$result = $service->inspect(array('B1','B1','PPM-NONEXISTENT-BRAND-EVIDENCE'));
if ( 2 !== $result['sampled'] || 1 !== ($result['brands']['EMAS'] ?? 0) || 1 !== $result['unknown'] ) { throw new RuntimeException(wp_json_encode($result)); }
$case = $service->inspect(array('b1'));
if ( ! empty($case['brands']) ) { throw new RuntimeException('SKU harf duyarlılığı korunmadı.'); }
$blocked = false;
try { $service->inspect(array_fill(0,201,'B1')); } catch (RuntimeException $e) { $blocked = true; }
if (!$blocked) { throw new RuntimeException('Örnek sınırı korunmadı.'); }
echo 'PASS: salt okunur marka kanıtı, kesin SKU, yinelenen kod ve örnek sınırı: '.wp_json_encode($result).PHP_EOL;
