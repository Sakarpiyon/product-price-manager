<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class SiemensPdf implements Definition { public static function config(): array { return array( 'id'=>'siemens-pdf','manufacturer'=>'Siemens','label'=>'SIEMENS (PDF)','file_types'=>array('pdf'),'parser'=>'pdf-lines','pdf_terms'=>array('SENTRON','Sipariş'),'default_currency'=>'TRY','sku_pattern'=>'\\b[0-9][A-Z0-9]{2,}(?:-[A-Z0-9.]+)?\\b','sku_mode'=>'last' ); } }
