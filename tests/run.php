<?php

require_once __DIR__ . '/bootstrap.php';

use ProductPriceManager\Import\ValueNormalizer;
use ProductPriceManager\SourceProfiles\Registry;

$failures = array();
$assert = static function ( bool $condition, string $message ) use ( &$failures ): void {
    if ( ! $condition ) { $failures[] = $message; }
};

$assert( 'ABC-01' === ValueNormalizer::sku( '  ABC-01  ' ), 'SKU yalnızca çevre boşluğunu kırpmadı.' );
$assert( 'abc-01' === ValueNormalizer::sku( 'abc-01' ), 'SKU anlamlı harf biçimini değiştirdi.' );
$assert( 0.0 === ValueNormalizer::price( '0' ), 'Sıfır fiyat geçerli kabul edilmedi.' );
$assert( null === ValueNormalizer::price( '-1' ), 'Negatif fiyat reddedilmedi.' );
$assert( null === ValueNormalizer::price( 'bedelsiz' ), 'Geçersiz fiyat sessizce sayıya çevrildi.' );
$assert( 'EUR' === ValueNormalizer::currency( 'eur' ), 'EUR normalize edilmedi.' );
$assert( null === ValueNormalizer::currency( 'GBP' ), 'Desteklenmeyen para birimi reddedilmedi.' );

$canonical_sku = new ReflectionMethod( \ProductPriceManager\WooCommerce\ProductLookup::class, 'canonical_sku' );
$assert( \ProductPriceManager\Import\ValueNormalizer::sku( "\u{00A0}ZCKD02\u{00A0}" ) === 'ZCKD02', 'SKU çevresindeki Unicode boşlukları temizlenmedi.' );
$assert(
    $canonical_sku->invoke( null, '5x2,5mm2 NMH' ) === $canonical_sku->invoke( null, '5x2,5 NMH' ),
    'NMH kablo SKU birim farkı eşdeğer kabul edilmedi.'
);
$assert(
    $canonical_sku->invoke( null, 'ABC-mm2-NMH' ) !== $canonical_sku->invoke( null, 'ABC-NMH' ),
    'NMH dışındaki genel SKU biçimleri gereğinden fazla gevşetildi.'
);
$assert( $canonical_sku->invoke( null, '35 SIAF' ) === $canonical_sku->invoke( null, '35 mm2 SİAF' ), 'SİAF mm2 birim farkı eşleştirilmedi.' );
$assert( $canonical_sku->invoke( null, '0,5 SIAF' ) === $canonical_sku->invoke( null, '0,50 SIAF' ), 'SİAF ondalık yazım farkı eşleştirilmedi.' );
$assert( $canonical_sku->invoke( null, '2,5 SIAF' ) !== $canonical_sku->invoke( null, '25 SIAF' ), 'Ondalıklı ve tam sayı SİAF kesitleri çakıştı.' );
$assert( $canonical_sku->invoke( null, '4x0,5mm2 SIMH' ) === $canonical_sku->invoke( null, '4x0,50 mm2 SIMH' ), 'SİMH ondalık yazım farkı eşleştirilmedi.' );
$assert( $canonical_sku->invoke( null, '001 175 320002 01 00' ) === $canonical_sku->invoke( null, '01 175 320002 01 00' ), 'Mutlusan eksik ön sıfır biçimi eşleştirilmedi.' );
$assert( $canonical_sku->invoke( null, '014 094 030010' ) !== $canonical_sku->invoke( null, '014 094 030010 10 00' ), 'Mutlusan ana ve varyant SKU biçimleri çakıştı.' );
$assert( $canonical_sku->invoke( null, 'RG3-12e' ) === $canonical_sku->invoke( null, 'RG3-12E' ), 'SKU büyük/küçük harf farkı eşdeğer kabul edilmedi.' );
$assert( $canonical_sku->invoke( null, 'TSP-13' ) === $canonical_sku->invoke( null, 'TSP-13.0' ), 'EMAS TSP gereksiz ondalık sıfır farkı eşleştirilmedi.' );
$assert( $canonical_sku->invoke( null, 'MKS1TMK-2,5' ) === $canonical_sku->invoke( null, 'MKS1TMK-2.50' ), 'EMAS MKS nokta/virgül ve ondalık hassasiyet farkı eşleştirilmedi.' );
$assert( $canonical_sku->invoke( null, 'TSP-13' ) !== $canonical_sku->invoke( null, 'TSP-1.3' ), 'EMAS tam sayı ve ondalıklı ürün aralıkları çakıştı.' );

$registry = new Registry();
$ids = array_map( static fn( $profile ) => $profile->id(), $registry->all() );
foreach ( array( 'schneider-low-voltage-xlsx', 'schneider-industrial-xlsx', 'schneider-main-xlsx', 'emas-xlsx', 'entes-xlsx', 'siemens-xlsx' ) as $id ) {
    $assert( in_array( $id, $ids, true ), "Kaynak profili kayıtlı değil: {$id}" );
}
$assert( count( $ids ) === count( array_unique( $ids ) ), 'Kaynak profili kimlikleri benzersiz değil.' );

if ( $failures ) {
    fwrite( STDERR, implode( PHP_EOL, $failures ) . PHP_EOL );
    exit( 1 );
}

echo 'Tüm çekirdek testleri başarılı.' . PHP_EOL;
