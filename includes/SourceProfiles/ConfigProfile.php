<?php

namespace ProductPriceManager\SourceProfiles;

use ProductPriceManager\SourceProfiles\Contracts\Profile;

final class ConfigProfile implements Profile {
    public function __construct( private array $config ) {}
    public function id(): string { return $this->config['id']; }
    public function manufacturer(): string { return $this->config['manufacturer']; }
    public function label(): string { return $this->config['label']; }
    public function file_types(): array { return $this->config['file_types']; }
    public function browser_config(): array { return $this->config; }
}

