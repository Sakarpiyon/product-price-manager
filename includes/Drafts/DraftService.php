<?php

namespace ProductPriceManager\Drafts;

use RuntimeException;

final class DraftService {
    public function update( int $session_id, int $row_id, array $input, int $user_id ): array {
        global $wpdb;
        $owner = $wpdb->get_var( $wpdb->prepare( "SELECT user_id FROM {$wpdb->prefix}ppm_sessions WHERE id=%d", $session_id ) );
        if ( ! $owner || ( (int) $owner !== $user_id && ! current_user_can( 'manage_woocommerce' ) ) ) {
            throw new RuntimeException( 'Taslağa erişim yetkiniz yok.' );
        }
        $status = $wpdb->get_var( $wpdb->prepare( "SELECT status FROM {$wpdb->prefix}ppm_sessions WHERE id=%d", $session_id ) );
        if ( in_array( $status, array( 'completed', 'processing' ), true ) ) { throw new RuntimeException( 'Bu oturum salt okunurdur.' ); }
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_rows WHERE id=%d AND session_id=%d", $row_id, $session_id ), ARRAY_A );
        if ( ! $row ) { throw new RuntimeException( 'Satır bulunamadı.' ); }

        $sale = $input['proposed_sale'] ?? null;
        if ( ! is_numeric( $sale ) || ! is_finite( (float) $sale ) || (float) $sale < 0 ) {
            throw new RuntimeException( 'Önerilen indirimli fiyat sıfır veya pozitif bir sayı olmalıdır.' );
        }
        $selected = ! empty( $input['selected'] ) && (int) $row['eligible'] ? 1 : 0;
        if ( false === $wpdb->update( $wpdb->prefix . 'ppm_rows', array( 'proposed_sale' => (float) $sale, 'selected' => $selected, 'draft_updated_at' => current_time( 'mysql', true ) ), array( 'id' => $row_id ) ) ) { throw new RuntimeException( 'Taslak kaydedilemedi.' ); }
        $wpdb->update( $wpdb->prefix . 'ppm_sessions', array( 'updated_at' => current_time( 'mysql', true ) ), array( 'id' => $session_id ) );
        return array( 'id' => $row_id, 'proposed_sale' => (float) $sale, 'selected' => $selected, 'saved_at' => current_time( 'mysql' ) );
    }
}
