<?php
namespace ProductPriceManager\WooCommerce;

final class BrandPolicy {
    // Exact alternate names verified against the local WooCommerce brand taxonomy.
    private const ALIASES = array(
        'Schneider Electric' => array( 'Schneider Electric', 'SCHNEIDER' ),
        'Telemecanique Sensors' => array( 'Telemecanique Sensors', 'TELEMECANİQUE' ),
        'FAMEL&ELCAB' => array( 'FAMEL', 'ELCAB' ),
    );

    public static function classify( array $names, string $manufacturer ): string {
        $names = array_filter( array_map( 'trim', $names ) );
        if ( ! $names ) { return 'empty'; }
        $allowed = self::ALIASES[ $manufacturer ] ?? array( $manufacturer );
        $allowed = array_map( static fn( $name ) => mb_strtolower( trim( $name ), 'UTF-8' ), $allowed );
        foreach ( $names as $name ) {
            if ( in_array( mb_strtolower( $name, 'UTF-8' ), $allowed, true ) ) { return 'matched'; }
        }
        return 'different';
    }

    public static function product( int $id, string $manufacturer ): string {
        $names = wp_get_post_terms( $id, 'product_brand', array( 'fields' => 'names' ) );
        if ( is_wp_error( $names ) ) { throw new \RuntimeException( 'Ürün marka bilgisi okunamadı.' ); }
        return self::classify( $names, $manufacturer );
    }
}
