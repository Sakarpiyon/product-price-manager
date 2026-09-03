<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class TelemecaniquePdf implements Definition { public static function config(): array { return array( 'id'=>'telemecanique-pdf','manufacturer'=>'Telemecanique Sensors','label'=>'TELEMECANIQUE SENSORS (PDF)','file_types'=>array('pdf'),'parser'=>'pdf-lines','pdf_terms'=>array('Telemecanique Sensors','Fiyat'),'default_currency'=>'EUR','sku_pattern'=>'\\b(?:X|Z)[A-Z0-9][A-Z0-9-]{3,}\\b','sku_mode'=>'last' ); } }
