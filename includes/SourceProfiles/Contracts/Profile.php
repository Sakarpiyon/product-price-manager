<?php

namespace ProductPriceManager\SourceProfiles\Contracts;

interface Profile {
    public function id(): string;
    public function manufacturer(): string;
    public function label(): string;
    public function file_types(): array;
    public function browser_config(): array;
}

