<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class SchneiderIndustrialExcel implements Definition { public static function config(): array { return array( 'id'=>'schneider-industrial-xlsx','manufacturer'=>'Schneider Electric','label'=>'Schneider - Endüstriyel Otomasyon (Excel)','file_types'=>array('xlsx','xls'),'sheet_pattern'=>'^EO Fiyat Listesi','header_terms'=>array('Referans','Liste Fiyatı','Birim'),'columns'=>array('sku'=>'Referans','name'=>'Açıklama','price_contains'=>'Liste Fiyatı','currency'=>'Birim'),'default_currency'=>'EUR' ); } }
