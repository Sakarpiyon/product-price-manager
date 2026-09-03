<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class EmasExcel implements Definition { public static function config(): array { return array( 'id'=>'emas-xlsx','manufacturer'=>'EMAS','label'=>'EMAS (Excel)','file_types'=>array('xlsx','xls'),'sheet_pattern'=>'.*','header_terms'=>array('Stok/Hizmet Kodu','Birim Fiyat'),'columns'=>array('sku'=>'Stok/Hizmet Kodu','name'=>'Stok/Hizmet Adı','price'=>'Birim Fiyat'),'default_currency'=>'TRY' ); } }
