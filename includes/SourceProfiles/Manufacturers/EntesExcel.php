<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class EntesExcel implements Definition { public static function config(): array { return array( 'id'=>'entes-xlsx','manufacturer'=>'ENTES','label'=>'ENTES (Excel)','file_types'=>array('xlsx','xls'),'sheet_pattern'=>'^GENEL LİSTE','header_terms'=>array('ÜRÜN KODU','Fiyat','Birim'),'columns'=>array('sku'=>'ÜRÜN KODU','name'=>'ÜRÜN MODELİ','price'=>'Fiyat','currency'=>'Birim'),'default_currency'=>'TRY' ); } }
