<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class FamelElcabOcrPdf implements Definition { public static function config(): array { return array( 'id'=>'famel-elcab-ocr-pdf','manufacturer'=>'FAMEL&ELCAB','label'=>'FAMEL&ELCAB (PDF - OCR)','file_types'=>array('pdf'),'parser'=>'pdf-ocr','default_currency'=>'TRY' ); } }
