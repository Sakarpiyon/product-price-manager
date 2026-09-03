<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class SchneiderMainExcel implements Definition { public static function config(): array { return array( 'id'=>'schneider-main-xlsx','manufacturer'=>'Schneider Electric','label'=>'Schneider - Ana Liste (Excel)','file_types'=>array('xlsx','xls'),'sheet_pattern'=>'^20\\.','header_terms'=>array('Referans','Liste Fiyatı','Para Birimi'),'columns'=>array('sku'=>'Referans','name'=>'Açıklama TR','price_contains'=>'Liste Fiyatı','currency'=>'Para Birimi'),'default_currency'=>'TRY' ); } }
