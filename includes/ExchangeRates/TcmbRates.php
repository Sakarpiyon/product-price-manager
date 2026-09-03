<?php

namespace ProductPriceManager\ExchangeRates;

use DateTimeImmutable;
use RuntimeException;

final class TcmbRates {
    private const LOOKBACK_DAYS = 15;

    public function latest(): array {
        $today = new DateTimeImmutable( current_time( 'Y-m-d' ), wp_timezone() );
        for ( $offset = 0; $offset < self::LOOKBACK_DAYS; $offset++ ) {
            $date = $today->modify( "-{$offset} days" );
            $cache_key = 'ppm_tcmb_' . $date->format( 'Ymd' );
            $cached = get_transient( $cache_key );
            if ( is_array( $cached ) ) { return $cached; }

            $url = sprintf( 'https://www.tcmb.gov.tr/kurlar/%s/%s.xml', $date->format( 'Ym' ), $date->format( 'dmY' ) );
            $response = wp_safe_remote_get( $url, array( 'timeout' => 8, 'redirection' => 2 ) );
            if ( is_wp_error( $response ) || 200 !== wp_remote_retrieve_response_code( $response ) ) { continue; }
            $rates = self::parse( wp_remote_retrieve_body( $response ), $date->format( 'Y-m-d' ) );
            if ( null === $rates ) { continue; }
            set_transient( $cache_key, $rates, DAY_IN_SECONDS );
            return $rates;
        }
        throw new RuntimeException( 'TCMB döviz kurlarına şu anda ulaşılamadı. Kurları elle girebilirsiniz.' );
    }

    public static function parse( string $xml_body, string $fallback_date ): ?array {
        if ( '' === trim( $xml_body ) || ! function_exists( 'simplexml_load_string' ) ) { return null; }
        $previous = libxml_use_internal_errors( true );
        $xml = simplexml_load_string( $xml_body, \SimpleXMLElement::class, LIBXML_NONET );
        libxml_clear_errors();
        libxml_use_internal_errors( $previous );
        if ( false === $xml ) { return null; }
        $values = array();
        foreach ( $xml->Currency as $currency ) {
            $code = strtoupper( (string) $currency['CurrencyCode'] );
            if ( in_array( $code, array( 'EUR', 'USD' ), true ) && '' !== trim( (string) $currency->ForexSelling ) ) {
                $values[ $code ] = (float) str_replace( ',', '.', trim( (string) $currency->ForexSelling ) );
            }
        }
        if ( empty( $values['EUR'] ) || empty( $values['USD'] ) ) { return null; }
        $published_date = $fallback_date;
        $parsed_date = DateTimeImmutable::createFromFormat( '!d.m.Y', trim( (string) $xml['Date'] ) );
        if ( false !== $parsed_date ) { $published_date = $parsed_date->format( 'Y-m-d' ); }
        return array( 'date' => $published_date, 'source' => 'TCMB Döviz Satış Kuru', 'EUR' => $values['EUR'], 'USD' => $values['USD'] );
    }
}
