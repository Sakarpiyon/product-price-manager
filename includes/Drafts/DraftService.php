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
        if ( ! in_array( $status, array( 'draft', 'partial' ), true ) ) { throw new RuntimeException( 'Bu oturum düzenlenemez.' ); }
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_rows WHERE id=%d AND session_id=%d", $row_id, $session_id ), ARRAY_A );
        if ( ! $row ) { throw new RuntimeException( 'Satır bulunamadı.' ); }

        $manual = 'live_unmatched' === $row['status'] && ! empty($input['manual_entry']);
        $sale = $input['proposed_sale'] ?? null;
        if ( ! is_numeric( $sale ) || ! is_finite( (float) $sale ) || (float) $sale < 0 ) {
            throw new RuntimeException( 'Önerilen indirimli fiyat sıfır veya pozitif bir sayı olmalıdır.' );
        }
        $values = array('proposed_sale'=>(float)$sale,'selected'=>0,'draft_updated_at'=>current_time('mysql',true));
        if ('live_unmatched' === $row['status']) {
            $regular=$input['proposed_regular'] ?? null;
            if ($manual && (!is_numeric($regular) || !is_finite((float)$regular) || (float)$regular<=0)) throw new RuntimeException('Manuel normal fiyat sıfırdan büyük olmalıdır.');
            if ($manual && (float)$sale>0 && (float)$sale >= (float)$regular) throw new RuntimeException('Manuel indirimli fiyat normal fiyattan küçük olmalıdır.');
            $values += array('proposed_regular'=>(float)$regular,'manual_entry'=>$manual?1:0,'eligible'=>$manual?1:0);
        }
        if ( false === $wpdb->update( $wpdb->prefix . 'ppm_rows', $values, array( 'id' => $row_id ) ) ) { throw new RuntimeException( 'Taslak kaydedilemedi.' ); }
        $wpdb->update( $wpdb->prefix . 'ppm_sessions', array( 'updated_at' => current_time( 'mysql', true ) ), array( 'id' => $session_id ) );
        return array( 'id'=>$row_id,'proposed_regular'=>$values['proposed_regular']??$row['proposed_regular'],'proposed_sale'=>(float)$sale,'manual_entry'=>$manual,'eligible'=>'live_unmatched'===$row['status']?$manual:(bool)$row['eligible'],'saved_at'=>current_time('mysql') );
    }
}
