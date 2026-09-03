<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class MetopOcrPdf implements Definition { public static function config(): array { return array( 'id'=>'metop-ocr-pdf','manufacturer'=>'METOP','label'=>'METOP (PDF - OCR)','file_types'=>array('pdf'),'parser'=>'pdf-ocr','default_currency'=>'TRY' ); } }
