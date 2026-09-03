<?php

require_once dirname( __DIR__ ) . '/includes/ExchangeRates/TcmbRates.php';

use ProductPriceManager\ExchangeRates\TcmbRates;

$xml = <<<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<Tarih_Date Tarih="01.09.2026" Date="09/01/2026">
  <Currency CurrencyCode="USD"><ForexSelling>41.1234</ForexSelling></Currency>
  <Currency CurrencyCode="EUR"><ForexSelling>48.5678</ForexSelling></Currency>
</Tarih_Date>
XML;

$rates = TcmbRates::parse( $xml, '2026-09-01' );
if ( ! is_array( $rates ) || 41.1234 !== $rates['USD'] || 48.5678 !== $rates['EUR'] || '2026-09-01' !== $rates['date'] ) {
    fwrite( STDERR, "TCMB XML ayrıştırma testi başarısız.\n" );
    exit( 1 );
}
if ( null !== TcmbRates::parse( '<broken>', '2026-09-01' ) ) {
    fwrite( STDERR, "Geçersiz XML reddedilmedi.\n" );
    exit( 1 );
}
echo "TCMB kur testi geçti.\n";
