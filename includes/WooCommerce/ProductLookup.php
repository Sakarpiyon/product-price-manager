<?php

namespace ProductPriceManager\WooCommerce;

use WC_Product;

final class ProductLookup {
    private ?array $scoped_skus = null;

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
            $sku = (string) get_post_meta( $id, '_sku', true );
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
        return array(
            'id'            => $product_id,
            'sku'           => $product->get_sku(),
            'name'          => $product->get_name(),
            'type'          => $product->get_type(),
            'brand'         => is_wp_error( $brands ) ? '' : implode( ', ', $brands ),
            'brand_names'   => is_wp_error( $brands ) ? array() : $brands,
            'regular_price' => '' === $product->get_regular_price() ? 0.0 : (float) $product->get_regular_price(),
            'sale_price'    => '' === $product->get_sale_price() ? 0.0 : (float) $product->get_sale_price(),
            'image'         => wp_get_attachment_image_url( $product->get_image_id(), 'thumbnail' ) ?: wc_placeholder_img_src( 'thumbnail' ),
        );
    }
}
