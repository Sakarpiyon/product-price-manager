<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class SiemensExcel implements Definition { public static function config(): array { return array( 'id'=>'siemens-xlsx','manufacturer'=>'Siemens','label'=>'Siemens (Excel)','file_types'=>array('xlsx','xls'),'sheet_pattern'=>'^TL Fiyatlı Ürünler$','header_terms'=>array('Ürün Kodu','Açıklamalar'),'columns'=>array('sku'=>'Ürün Kodu','name'=>'Açıklamalar','price_contains'=>'Nisan 2026'),'default_currency'=>'TRY' ); } }
