<?php

function sanitize_text_field( $value ) { return trim( strip_tags( (string) $value ) ); }

spl_autoload_register( static function ( string $class ): void {
    $prefix = 'ProductPriceManager\\';
    if ( 0 !== strpos( $class, $prefix ) ) { return; }
    $file = dirname( __DIR__ ) . '/includes/' . str_replace( '\\', '/', substr( $class, strlen( $prefix ) ) ) . '.php';
    if ( is_readable( $file ) ) { require_once $file; }
} );
