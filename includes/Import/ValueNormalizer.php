<?php

namespace ProductPriceManager\Import;

final class ValueNormalizer {
    public static function sku( mixed $value ): string {
        $value = sanitize_text_field( (string) $value );
        return preg_replace( '/^[\p{Z}\s]+|[\p{Z}\s]+$/u', '', $value ) ?? trim( $value );
    }

    public static function price( mixed $value ): ?float {
        if ( ! is_numeric( $value ) ) { return null; }
        $price = (float) $value;
        return is_finite( $price ) && $price >= 0 ? $price : null;
    }

    public static function currency( mixed $value ): ?string {
        $currency = strtoupper( sanitize_text_field( (string) $value ) );
        $allowed=(new \ProductPriceManager\Currency\CurrencyBridge())->currencies();return isset($allowed[$currency])?$currency:null;
    }
}
