<?php

namespace ProductPriceManager\WooCommerce;

use WC_Product;

final class ProductLookup {
    private ?array $scoped_skus = null;

    public function counts( string $manufacturer ): array {
        global $wpdb;
        if ( '' === $manufacturer ) { throw new \RuntimeException( 'Marka seçimi gereklidir.' ); }
        $terms = get_terms( array( 'taxonomy' => 'product_brand', 'hide_empty' => false ) );
        if ( is_wp_error( $terms ) ) { throw new \RuntimeException( 'Marka listesi okunamadı.' ); }
        $term_ids = array();
        foreach ( $terms as $term ) {
            if ( 'matched' === BrandPolicy::classify( array( $term->name ), $manufacturer ) ) { $term_ids[] = (int) $term->term_taxonomy_id; }
        }
        // Count product records, not variations; use the same statuses as brand matching.
        $where = "post_type = 'product' AND post_status IN ('publish','private','draft','pending','future')";
        $total = $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE {$where}" );
        if ( $wpdb->last_error ) { throw new \RuntimeException( 'Ürün sayıları okunamadı.' ); }
        $brand = 0;
        if ( $term_ids ) {
            $ids = implode( ',', $term_ids );
            $brand = $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE {$where} AND ID IN (SELECT object_id FROM {$wpdb->term_relationships} WHERE term_taxonomy_id IN ({$ids}))" );
            if ( $wpdb->last_error ) { throw new \RuntimeException( 'Marka ürün sayısı okunamadı.' ); }
        }
        return array( 'total' => (int) $total, 'brand' => (int) $brand );
    }

    public function match_count( string $manufacturer, array $skus ): array {
        if ( '' === $manufacturer ) { throw new \RuntimeException( 'Marka seçimi gereklidir.' ); }
        if ( count( $skus ) > 60000 ) { throw new \RuntimeException( 'Kontrol edilecek ürün kodu sınırı aşıldı.' ); }
        $this->scope( 'brand', $manufacturer );
        $unique = array();
        foreach ( $skus as $sku ) {
            $normalized = \ProductPriceManager\Import\ValueNormalizer::sku( $sku );
            if ( '' !== $normalized ) { $unique[ $normalized ] = true; }
        }
        $matched = 0;
        foreach ( array_keys( $unique ) as $sku ) {
            if ( null !== $this->by_sku( $sku ) ) { $matched++; }
        }
        return array( 'checked' => count( $unique ), 'matched' => $matched );
    }

    /** Returns only exact or uniquely-normalized SKU candidates inside the selected brand. */
    public function resolve_skus( string $manufacturer, array $skus ): array {
        if ( '' === $manufacturer ) { throw new \RuntimeException( 'Marka seçimi gereklidir.' ); }
        if ( count( $skus ) > 60000 ) { throw new \RuntimeException( 'Kontrol edilecek ürün kodu sınırı aşıldı.' ); }
        $this->scope( 'brand', $manufacturer );
        $catalog = array_keys( array_filter( $this->scoped_skus ?? array() ) );
        $canonical = array(); $confusion = array();
        foreach ( $catalog as $sku ) {
            $canonical[ self::canonical_sku( $sku ) ][] = $sku;
            if ( preg_match( '/[A-Z]/i', $sku ) && preg_match( '/\d/', $sku ) ) { $confusion[ self::confusion_sku( $sku ) ][] = $sku; }
        }
        $results = array();
        foreach ( array_values( array_unique( array_map( static fn( $sku ) => trim( sanitize_text_field( (string) $sku ) ), $skus ) ) ) as $sku ) {
            if ( '' === $sku ) { continue; }
            if ( isset( $this->scoped_skus[ $sku ] ) && $this->scoped_skus[ $sku ] ) {
                $results[ $sku ] = array( 'sku' => $sku, 'method' => 'exact' ); continue;
            }
            $matches = $canonical[ self::canonical_sku( $sku ) ] ?? array();
            $method = 'format';
            if ( 1 !== count( $matches ) && preg_match( '/[A-Z]/i', $sku ) && preg_match( '/\d/', $sku ) ) {
                $matches = $confusion[ self::confusion_sku( $sku ) ] ?? array(); $method = 'ocr';
            }
            $matches = array_values( array_unique( $matches ) );
            $results[ $sku ] = 1 === count( $matches )
                ? array( 'sku' => $matches[0], 'method' => $method )
                : array( 'sku' => null, 'method' => count( $matches ) > 1 ? 'ambiguous' : 'none' );
        }
        return $results;
    }

    private static function canonical_sku( string $sku ): string {
        $sku = mb_strtoupper( trim( $sku ), 'UTF-8' );
        $sku = strtr( $sku, array( 'İ'=>'I', 'Ş'=>'S', 'Ğ'=>'G', 'Ü'=>'U', 'Ö'=>'O', 'Ç'=>'C', '²'=>'2' ) );
        if ( preg_match( '/^(\d+(?:[.,]\d+)?)\s*(?:MM2)?\s*(SIAF(?:\s*GL)?)$/', $sku, $match ) ) {
            $size = rtrim( rtrim( number_format( (float) str_replace( ',', '.', $match[1] ), 3, '.', '' ), '0' ), '.' );
            return str_replace( '.', 'D', $size ) . str_replace( ' ', '', $match[2] );
        }
        if ( preg_match( '/^(\d{1,2})\s*X\s*(\d+(?:[.,]\d+)?)\s*(?:MM2)?\s*(NMH|SIMH)$/', $sku, $match ) ) {
            $section = rtrim( rtrim( number_format( (float) str_replace( ',', '.', $match[2] ), 3, '.', '' ), '0' ), '.' );
            return (int) $match[1] . 'X' . str_replace( '.', 'D', $section ) . $match[3];
        }
        // EMAS uses variable decimal precision for motor-protection ranges:
        // live SKUs may end in 13 or 2,5 while the PDF prints 13.0 or 2.50.
        // Limit this to the known numeric-suffix families so unrelated product
        // identifiers cannot be merged accidentally.
        if ( preg_match( '/^(TSP|MKS1TMK)-(\d+(?:[.,]\d+)?)$/', $sku, $match ) ) {
            $range = rtrim( rtrim( number_format( (float) str_replace( ',', '.', $match[2] ), 3, '.', '' ), '0' ), '.' );
            return $match[1] . str_replace( '.', 'D', $range );
        }
        // Mutlusan numeric SKUs use a three-digit family prefix in the price
        // list. A small number of live records lost one leading zero. Normalize
        // that prefix only for the complete, structured numeric SKU shape; the
        // caller still accepts the result only when it identifies one candidate.
        if ( preg_match( '/^(\d{1,3})\s+(\d{3})\s+(\d{6})(?:\s+(\d{2})\s+(\d{2}))?$/', $sku, $match ) ) {
            return str_pad( $match[1], 3, '0', STR_PAD_LEFT ) . $match[2] . $match[3] . ( isset( $match[4] ) ? $match[4] . $match[5] : '' );
        }
        $canonical = preg_replace( '/[^A-Z0-9]+/', '', $sku ) ?: '';
        // FAMEL/ELCAB live NMH SKUs omit the optional square-millimetre marker
        // used by the PDF parser (for example 5x2,5mm2 NMH vs 5x2,5 NMH).
        return $canonical;
    }

    private static function confusion_sku( string $sku ): string {
        return strtr( self::canonical_sku( $sku ), array( 'O'=>'0', 'Q'=>'0', 'I'=>'1', 'L'=>'1' ) );
    }

    public function scope( string $mode, string $manufacturer ): void {
        $this->scoped_skus = null;
        if ( 'brand' !== $mode ) { return; }
        $this->scoped_skus = array();
        $terms = get_terms( array( 'taxonomy' => 'product_brand', 'hide_empty' => false ) );
        if ( is_wp_error( $terms ) ) { throw new \RuntimeException( 'Marka listesi okunamadı.' ); }
        $term_ids = array();
        foreach ( $terms as $term ) {
            if ( 'matched' === BrandPolicy::classify( array( $term->name ), $manufacturer ) ) { $term_ids[] = $term->term_id; }
        }
        if ( ! $term_ids ) { return; }
        $ids = get_posts( array( 'post_type' => 'product', 'post_status' => array( 'publish', 'private', 'draft', 'pending', 'future' ), 'posts_per_page' => -1, 'fields' => 'ids',
            'tax_query' => array( array( 'taxonomy' => 'product_brand', 'field' => 'term_id', 'terms' => $term_ids ) ) ) );
        foreach ( $ids as $id ) {
            $sku = \ProductPriceManager\Import\ValueNormalizer::sku( get_post_meta( $id, '_sku', true ) );
            if ( '' === $sku ) { continue; }
            $this->scoped_skus[ $sku ] = array_key_exists( $sku, $this->scoped_skus ) ? 0 : $id;
        }
    }

    public function by_sku( string $sku ): ?array {
        $product_id = null === $this->scoped_skus ? wc_get_product_id_by_sku( $sku ) : ( $this->scoped_skus[ $sku ] ?? 0 );
        if ( ! $product_id ) {
            return null;
        }
        $product = wc_get_product( $product_id );
        if ( ! $product instanceof WC_Product ) {
            return null;
        }

        $brands = wp_get_post_terms( $product_id, 'product_brand', array( 'fields' => 'names' ) );
        $source=(new \ProductPriceManager\Currency\CurrencyBridge())->source($product);return array(
            'id'            => $product_id,
            'sku'           => \ProductPriceManager\Import\ValueNormalizer::sku( $product->get_sku() ),
            'name'          => $product->get_name(),
            'type'          => $product->get_type(),
            'brand'         => is_wp_error( $brands ) ? '' : implode( ', ', $brands ),
            'brand_names'   => is_wp_error( $brands ) ? array() : $brands,
            'regular_price' => (float)($source['regular']?:0),
            'sale_price'    => (float)($source['sale']?:0),
            'currency'      => $source['currency'],
            'image'         => wp_get_attachment_image_url( $product->get_image_id(), 'thumbnail' ) ?: wc_placeholder_img_src( 'thumbnail' ),
        );
    }
}
