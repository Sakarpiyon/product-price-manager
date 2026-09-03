<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class SchneiderLowVoltageExcel implements Definition { public static function config(): array { return array( 'id'=>'schneider-low-voltage-xlsx','manufacturer'=>'Schneider Electric','label'=>'Schneider - Alçak Gerilim (Excel)','file_types'=>array('xlsx','xls'),'sheet_pattern'=>'^FL$','header_terms'=>array('Ref','Liste Fiyatı','Para Birimi'),'columns'=>array('sku'=>'Ref','name'=>'Açıklama','price'=>'Liste Fiyatı','currency'=>'Para Birimi'),'default_currency'=>'EUR' ); } }
