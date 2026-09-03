<?php

namespace ProductPriceManager\SourceProfiles;

use InvalidArgumentException;
use ProductPriceManager\SourceProfiles\Manufacturers\SchneiderLowVoltageExcel;
use ProductPriceManager\SourceProfiles\Manufacturers\SchneiderIndustrialExcel;
use ProductPriceManager\SourceProfiles\Manufacturers\SchneiderMainExcel;
use ProductPriceManager\SourceProfiles\Manufacturers\EmasExcel;
use ProductPriceManager\SourceProfiles\Manufacturers\EntesExcel;
use ProductPriceManager\SourceProfiles\Manufacturers\SiemensExcel;
use ProductPriceManager\SourceProfiles\Manufacturers\TelemecaniquePdf;
use ProductPriceManager\SourceProfiles\Manufacturers\MutlusanPdf;
use ProductPriceManager\SourceProfiles\Manufacturers\EntesPdf;
use ProductPriceManager\SourceProfiles\Manufacturers\SiemensPdf;
use ProductPriceManager\SourceProfiles\Manufacturers\EmasPdf;
use ProductPriceManager\SourceProfiles\Manufacturers\MetopOcrPdf;
use ProductPriceManager\SourceProfiles\Manufacturers\KondasOcrPdf;
use ProductPriceManager\SourceProfiles\Manufacturers\FamelElcabOcrPdf;

final class Registry {
    /** @var array<string,ConfigProfile> */
    private array $profiles = array();

    public function __construct() {
        foreach ( $this->definitions() as $definition ) {
            $profile = new ConfigProfile( $definition );
            $this->profiles[ $profile->id() ] = $profile;
        }
    }

    public function all(): array {
        return array_values( $this->profiles );
    }

    public function get( string $id ): ConfigProfile {
        if ( ! isset( $this->profiles[ $id ] ) ) {
            throw new InvalidArgumentException( 'Geçersiz kaynak profili.' );
        }
        return $this->profiles[ $id ];
    }

    private function definitions(): array {
        return array_map( static fn( string $class ): array => $class::config(), array(
            SchneiderLowVoltageExcel::class, SchneiderIndustrialExcel::class, SchneiderMainExcel::class,
            EmasExcel::class, EntesExcel::class, SiemensExcel::class,
            TelemecaniquePdf::class, MutlusanPdf::class, EntesPdf::class, SiemensPdf::class, EmasPdf::class,
            MetopOcrPdf::class, KondasOcrPdf::class, FamelElcabOcrPdf::class,
        ) );
    }
}
