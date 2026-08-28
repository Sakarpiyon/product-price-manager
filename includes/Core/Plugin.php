<?php

namespace ProductPriceManager\Core;

use ProductPriceManager\Admin\Admin;
use ProductPriceManager\Api\Routes;
use ProductPriceManager\Database\Migrator;
use ProductPriceManager\SourceProfiles\Registry;

defined( 'ABSPATH' ) || exit;

final class Plugin {
    private static ?self $instance = null;

    public static function instance(): self {
        return self::$instance ??= new self();
    }

    private function __construct() {}

    public function boot(): void {
        Migrator::maybe_upgrade();

        if ( ! class_exists( 'WooCommerce' ) ) {
            add_action( 'admin_notices', array( $this, 'dependency_notice' ) );
            return;
        }

        $registry = new Registry();
        ( new Admin( $registry ) )->register();
        ( new Routes( $registry ) )->register();
    }

    public function dependency_notice(): void {
        if ( ! current_user_can( 'activate_plugins' ) ) {
            return;
        }
        echo '<div class="notice notice-error"><p>';
        echo esc_html__( 'Product Price Manager çalışmak için WooCommerce eklentisinin etkin olmasını gerektirir.', 'product-price-manager' );
        echo '</p></div>';
    }
}

