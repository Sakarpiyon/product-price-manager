<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class EmasPdf implements Definition { public static function config(): array { return array( 'id'=>'emas-pdf','manufacturer'=>'EMAS','label'=>'EMAS (PDF - kesin kodlar)','file_types'=>array('pdf'),'parser'=>'pdf-lines','pdf_terms'=>array('EMAS','fiyat'),'default_currency'=>'TRY','sku_pattern'=>'\\b(?=[A-Z0-9.,-]*\\d)[A-Z][A-Z0-9]*(?:-[A-Z0-9]+(?:[.,][A-Z0-9]+)*)?\\b','sku_mode'=>'first' ); } }
