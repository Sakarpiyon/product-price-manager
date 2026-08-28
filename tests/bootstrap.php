<?php

function sanitize_text_field( $value ) { return trim( strip_tags( (string) $value ) ); }

require_once dirname( __DIR__ ) . '/includes/SourceProfiles/Contracts/Profile.php';
require_once dirname( __DIR__ ) . '/includes/SourceProfiles/ConfigProfile.php';
require_once dirname( __DIR__ ) . '/includes/SourceProfiles/Registry.php';
require_once dirname( __DIR__ ) . '/includes/Import/ValueNormalizer.php';

