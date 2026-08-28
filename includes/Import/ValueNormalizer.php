<?php

namespace ProductPriceManager\Import;

final class ValueNormalizer {
    public static function sku( mixed $value ): string {
        return trim( sanitize_text_field( (string) $value ) );
    }

    public static function price( mixed $value ): ?float {
        if ( ! is_numeric( $value ) ) { return null; }
        $price = (float) $value;
        return is_finite( $price ) && $price >= 0 ? $price : null;
    }

    public static function currency( mixed $value ): ?string {
        $currency = strtoupper( sanitize_text_field( (string) $value ) );
        return in_array( $currency, array( 'TRY', 'EUR', 'USD' ), true ) ? $currency : null;
    }
}

