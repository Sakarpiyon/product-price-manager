<?php
// Read-only check: wp eval-file <path>.
$lookup = new \ProductPriceManager\WooCommerce\ProductLookup();
$counts = $lookup->counts( 'Siemens' );
$missing = $lookup->counts( 'ppm-nonexistent-brand-count-test' );
if ( ! is_int( $counts['total'] ) || $counts['brand'] > $counts['total'] || 0 !== $missing['brand'] || $missing['total'] !== $counts['total'] ) {
    throw new \RuntimeException( 'Ürün sayacı kontrolü başarısız.' );
}
$alias = $lookup->counts( 'Schneider Electric' );
$direct = $lookup->counts( 'SCHNEIDER' );
if ( $alias !== $direct ) { throw new \RuntimeException( 'Marka takma adı sayımı farklı.' ); }
echo 'PASS: ürün sayıları ve marka kapsamı: ' . wp_json_encode( $counts ) . PHP_EOL;
