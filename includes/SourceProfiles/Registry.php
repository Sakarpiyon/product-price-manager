<?php

namespace ProductPriceManager\SourceProfiles;

use InvalidArgumentException;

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
        return array(
            array( 'id' => 'schneider-low-voltage-xlsx', 'manufacturer' => 'Schneider Electric', 'label' => 'Schneider - Alçak Gerilim (Excel)', 'file_types' => array( 'xlsx', 'xls' ), 'sheet_pattern' => '^FL$', 'header_terms' => array( 'Ref', 'Liste Fiyatı', 'Para Birimi' ), 'columns' => array( 'sku' => 'Ref', 'name' => 'Açıklama', 'price' => 'Liste Fiyatı', 'currency' => 'Para Birimi' ), 'default_currency' => 'EUR' ),
            array( 'id' => 'schneider-industrial-xlsx', 'manufacturer' => 'Schneider Electric', 'label' => 'Schneider - Endüstriyel Otomasyon (Excel)', 'file_types' => array( 'xlsx', 'xls' ), 'sheet_pattern' => '^EO Fiyat Listesi', 'header_terms' => array( 'Referans', 'Liste Fiyatı', 'Birim' ), 'columns' => array( 'sku' => 'Referans', 'name' => 'Açıklama', 'price_contains' => 'Liste Fiyatı', 'currency' => 'Birim' ), 'default_currency' => 'EUR' ),
            array( 'id' => 'schneider-main-xlsx', 'manufacturer' => 'Schneider Electric', 'label' => 'Schneider - Ana Liste (Excel)', 'file_types' => array( 'xlsx', 'xls' ), 'sheet_pattern' => '^20\\.', 'header_terms' => array( 'Referans', 'Liste Fiyatı', 'Para Birimi' ), 'columns' => array( 'sku' => 'Referans', 'name' => 'Açıklama TR', 'price_contains' => 'Liste Fiyatı', 'currency' => 'Para Birimi' ), 'default_currency' => 'TRY' ),
            array( 'id' => 'emas-xlsx', 'manufacturer' => 'EMAS', 'label' => 'EMAS (Excel)', 'file_types' => array( 'xlsx', 'xls' ), 'sheet_pattern' => '.*', 'header_terms' => array( 'Stok/Hizmet Kodu', 'Birim Fiyat' ), 'columns' => array( 'sku' => 'Stok/Hizmet Kodu', 'name' => 'Stok/Hizmet Adı', 'price' => 'Birim Fiyat' ), 'default_currency' => 'TRY' ),
            array( 'id' => 'entes-xlsx', 'manufacturer' => 'ENTES', 'label' => 'ENTES (Excel)', 'file_types' => array( 'xlsx', 'xls' ), 'sheet_pattern' => '^GENEL LİSTE', 'header_terms' => array( 'ÜRÜN KODU', 'Fiyat', 'Birim' ), 'columns' => array( 'sku' => 'ÜRÜN KODU', 'name' => 'ÜRÜN MODELİ', 'price' => 'Fiyat', 'currency' => 'Birim' ), 'default_currency' => 'TRY' ),
            array( 'id' => 'siemens-xlsx', 'manufacturer' => 'Siemens', 'label' => 'Siemens (Excel)', 'file_types' => array( 'xlsx', 'xls' ), 'sheet_pattern' => '^TL Fiyatlı Ürünler$', 'header_terms' => array( 'Ürün Kodu', 'Açıklamalar' ), 'columns' => array( 'sku' => 'Ürün Kodu', 'name' => 'Açıklamalar', 'price_contains' => 'Nisan 2026' ), 'default_currency' => 'TRY' ),
            array( 'id' => 'telemecanique-pdf', 'manufacturer' => 'Telemecanique Sensors', 'label' => 'Telemecanique Sensors (metin PDF)', 'file_types' => array( 'pdf' ), 'parser' => 'pdf-lines', 'default_currency' => 'EUR', 'sku_pattern' => '[A-Z][A-Z0-9-]{5,}', 'price_pattern' => '\\d{1,3}(?:[.\\s]\\d{3})*,\\d{2}$' ),
            array( 'id' => 'mutlusan-pdf', 'manufacturer' => 'Mutlusan', 'label' => 'Mutlusan (metin PDF)', 'file_types' => array( 'pdf' ), 'parser' => 'pdf-lines', 'default_currency' => 'TRY', 'sku_pattern' => '(?:\\d{3}\\s+){4,5}\\d{2}', 'price_pattern' => '\\d{1,3}(?:\\.\\d{3})*,\\d{2}$' ),
            array( 'id' => 'entes-pdf', 'manufacturer' => 'ENTES', 'label' => 'ENTES (metin PDF)', 'file_types' => array( 'pdf' ), 'parser' => 'pdf-lines', 'default_currency' => 'TRY', 'sku_pattern' => '[A-Z]\\d{3,}', 'price_pattern' => '\\d{1,3}(?:[.\\s]\\d{3})*(?:,\\d{2})?$' ),
            array( 'id' => 'unsupported-ocr-pdf', 'manufacturer' => 'Diğer', 'label' => 'Taranmış/Görüntü PDF - OCR gerekli', 'file_types' => array( 'pdf' ), 'parser' => 'ocr-required', 'default_currency' => 'TRY' ),
        );
    }
}

