<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class EntesPdf implements Definition { public static function config(): array { return array( 'id'=>'entes-pdf','manufacturer'=>'ENTES','label'=>'ENTES (PDF)','file_types'=>array('pdf'),'parser'=>'pdf-lines','pdf_terms'=>array('ENTES','Fiyat'),'default_currency'=>'TRY','sku_pattern'=>'\\bM\\d{3,5}\\b','sku_mode'=>'last' ); } }
