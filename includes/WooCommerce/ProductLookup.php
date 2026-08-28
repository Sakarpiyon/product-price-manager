<?php

namespace ProductPriceManager\WooCommerce;

use WC_Product;

final class ProductLookup {
    public function by_sku( string $sku ): ?array {
        $product_id = wc_get_product_id_by_sku( $sku );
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
            'regular_price' => '' === $product->get_regular_price() ? 0.0 : (float) $product->get_regular_price(),
            'sale_price'    => '' === $product->get_sale_price() ? 0.0 : (float) $product->get_sale_price(),
            'image'         => wp_get_attachment_image_url( $product->get_image_id(), 'thumbnail' ) ?: wc_placeholder_img_src( 'thumbnail' ),
        );
    }
}

