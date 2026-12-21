export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      all_in_awards: {
        Row: {
          adjusted_micro: number | null;
          award: number;
          definition: string;
          delta_micro: number | null;
          engine: string;
          equity_d: number;
          equity_n: number;
          expected_micro: number;
          net: number;
          owner_id: string;
          player_id: string;
          revision_id: string;
          seat: number;
          standard_error: number | null;
        };
        ComputedFields: never;
        Insert: {
          adjusted_micro?: never;
          award: number;
          definition: string;
          delta_micro?: never;
          engine: string;
          equity_d: number;
          equity_n: number;
          expected_micro: number;
          net: number;
          owner_id: string;
          player_id: string;
          revision_id: string;
          seat: number;
          standard_error?: number | null;
        };
        Update: {
          adjusted_micro?: never;
          award?: number;
          definition?: string;
          delta_micro?: never;
          engine?: string;
          equity_d?: number;
          equity_n?: number;
          expected_micro?: number;
          net?: number;
          owner_id?: string;
          player_id?: string;
          revision_id?: string;
          seat?: number;
          standard_error?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "all_in_awards_owner_id_revision_id_engine_definition_fkey";
            columns: ["owner_id", "revision_id", "engine", "definition"];
            isOneToOne: false;
            referencedRelation: "all_in_runs";
            referencedColumns: [
              "owner_id",
              "revision_id",
              "engine",
              "definition",
            ];
          },
          {
            foreignKeyName: "all_in_awards_owner_id_revision_id_seat_player_id_fkey";
            columns: ["owner_id", "revision_id", "seat", "player_id"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: [
              "owner_id",
              "revision_id",
              "seat_index",
              "player_id",
            ];
          },
          {
            foreignKeyName: "all_in_awards_owner_id_revision_id_seat_player_id_fkey";
            columns: ["owner_id", "revision_id", "seat", "player_id"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: [
              "owner_id",
              "revision_id",
              "seat_index",
              "player_id",
            ];
          },
        ];
      };
      all_in_runs: {
        Row: {
          definition: string;
          distributable: number | null;
          engine: string;
          fingerprint: string;
          lock_sequence: number | null;
          lock_street: Database["public"]["Enums"]["poker_street"] | null;
          method: string | null;
          outcomes: number | null;
          owner_id: string;
          pot_index: number | null;
          reason: string | null;
          revision_id: string;
          samples: number | null;
          seed: number | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          definition: string;
          distributable?: number | null;
          engine: string;
          fingerprint: string;
          lock_sequence?: number | null;
          lock_street?: Database["public"]["Enums"]["poker_street"] | null;
          method?: string | null;
          outcomes?: number | null;
          owner_id: string;
          pot_index?: number | null;
          reason?: string | null;
          revision_id: string;
          samples?: number | null;
          seed?: number | null;
          status: string;
          updated_at?: string;
        };
        Update: {
          definition?: string;
          distributable?: number | null;
          engine?: string;
          fingerprint?: string;
          lock_sequence?: number | null;
          lock_street?: Database["public"]["Enums"]["poker_street"] | null;
          method?: string | null;
          outcomes?: number | null;
          owner_id?: string;
          pot_index?: number | null;
          reason?: string | null;
          revision_id?: string;
          samples?: number | null;
          seed?: number | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "all_in_runs_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "all_in_runs_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "all_in_runs_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "all_in_runs_owner_id_revision_id_lock_sequence_fkey";
            columns: ["owner_id", "revision_id", "lock_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "all_in_runs_owner_id_revision_id_lock_sequence_fkey";
            columns: ["owner_id", "revision_id", "lock_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events_exact";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
        ];
      };
      archive_restore_jobs: {
        Row: {
          chunk_count: number;
          created_at: string;
          fingerprint: string | null;
          id: string;
          last_accessed: string;
          next_chunk: number;
          owner_id: string;
          results: NonNullable<Json>;
          size: number;
          staged_bytes: number;
          state: string;
          summary: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          chunk_count?: number;
          created_at?: string;
          fingerprint?: string | null;
          id?: string;
          last_accessed?: string;
          next_chunk?: number;
          owner_id?: string;
          results?: NonNullable<Json>;
          size: number;
          staged_bytes?: number;
          state?: string;
          summary?: NonNullable<Json>;
        };
        Update: {
          chunk_count?: number;
          created_at?: string;
          fingerprint?: string | null;
          id?: string;
          last_accessed?: string;
          next_chunk?: number;
          owner_id?: string;
          results?: NonNullable<Json>;
          size?: number;
          staged_bytes?: number;
          state?: string;
          summary?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "archive_restore_jobs_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      calculation_versions: {
        Row: {
          calculation_key: string;
          created_at: string;
          id: string;
          metadata: NonNullable<Json>;
          owner_id: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          calculation_key: string;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          owner_id?: string;
          version: string;
        };
        Update: {
          calculation_key?: string;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          owner_id?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calculation_versions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      generated_note_evidence: {
        Row: {
          calculation_version_id: string;
          event_sequence: number | null;
          evidence: NonNullable<Json>;
          evidence_key: string;
          id: string;
          owner_id: string;
          revision_id: string;
          rule_key: string;
          seat_index: number;
        };
        ComputedFields: never;
        Insert: {
          calculation_version_id: string;
          event_sequence?: number | null;
          evidence: NonNullable<Json>;
          evidence_key: string;
          id?: string;
          owner_id?: string;
          revision_id: string;
          rule_key: string;
          seat_index: number;
        };
        Update: {
          calculation_version_id?: string;
          event_sequence?: number | null;
          evidence?: NonNullable<Json>;
          evidence_key?: string;
          id?: string;
          owner_id?: string;
          revision_id?: string;
          rule_key?: string;
          seat_index?: number;
        };
        Relationships: [
          {
            foreignKeyName: "generated_note_evidence_owner_id_calculation_version_id_fkey";
            columns: ["owner_id", "calculation_version_id"];
            isOneToOne: false;
            referencedRelation: "calculation_versions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "generated_note_evidence_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_note_evidence_owner_id_revision_id_event_sequenc_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "generated_note_evidence_owner_id_revision_id_event_sequenc_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events_exact";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "generated_note_evidence_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "generated_note_evidence_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
        ];
      };
      hand_conflict_resolutions: {
        Row: {
          decided_at: string;
          decision: string;
          hand_id: string;
          id: string;
          owner_id: string;
          revision_id: string;
          source_record_id: string;
        };
        ComputedFields: never;
        Insert: {
          decided_at?: string;
          decision: string;
          hand_id: string;
          id?: string;
          owner_id?: string;
          revision_id: string;
          source_record_id: string;
        };
        Update: {
          decided_at?: string;
          decision?: string;
          hand_id?: string;
          id?: string;
          owner_id?: string;
          revision_id?: string;
          source_record_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id"];
          },
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_conflict_resolutions_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: true;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      hand_events: {
        Row: {
          all_in: boolean | null;
          byte_from: number | null;
          byte_to: number | null;
          contributed: number | null;
          forced_bet: Database["public"]["Enums"]["poker_forced_bet"] | null;
          id: string;
          kind: Database["public"]["Enums"]["poker_event_kind"];
          owner_id: string;
          raise_to: number | null;
          returned: number | null;
          revision_id: string;
          runout: number | null;
          seat_index: number | null;
          sequence: number;
          source_record_id: string | null;
          street: Database["public"]["Enums"]["poker_street"];
        };
        ComputedFields: never;
        Insert: {
          all_in?: boolean | null;
          byte_from?: number | null;
          byte_to?: number | null;
          contributed?: number | null;
          forced_bet?: Database["public"]["Enums"]["poker_forced_bet"] | null;
          id?: string;
          kind: Database["public"]["Enums"]["poker_event_kind"];
          owner_id?: string;
          raise_to?: number | null;
          returned?: number | null;
          revision_id: string;
          runout?: number | null;
          seat_index?: number | null;
          sequence: number;
          source_record_id?: string | null;
          street: Database["public"]["Enums"]["poker_street"];
        };
        Update: {
          all_in?: boolean | null;
          byte_from?: number | null;
          byte_to?: number | null;
          contributed?: number | null;
          forced_bet?: Database["public"]["Enums"]["poker_forced_bet"] | null;
          id?: string;
          kind?: Database["public"]["Enums"]["poker_event_kind"];
          owner_id?: string;
          raise_to?: number | null;
          returned?: number | null;
          revision_id?: string;
          runout?: number | null;
          seat_index?: number | null;
          sequence?: number;
          source_record_id?: string | null;
          street?: Database["public"]["Enums"]["poker_street"];
        };
        Relationships: [
          {
            foreignKeyName: "hand_events_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "hand_events_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      hand_revisions: {
        Row: {
          ante: number | null;
          big_blind: number | null;
          button_seat: number | null;
          capacity: number;
          created_at: string;
          currency: string | null;
          forced_bet_rules: NonNullable<Json>;
          hand_id: string;
          hero_seat: number | null;
          id: string;
          minor_scale: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          occurred_at: string | null;
          origin: string;
          owner_id: string;
          previous_revision_id: string | null;
          previous_revision_no: number | null;
          revision_no: number;
          runout_count: number | null;
          sealed: boolean;
          small_blind: number | null;
          source_offset_minutes: number | null;
          source_record_id: string | null;
          source_timezone: string | null;
          status: Database["public"]["Enums"]["poker_hand_status"];
          tournament_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ante?: number | null;
          big_blind?: number | null;
          button_seat?: number | null;
          capacity: number;
          created_at?: string;
          currency?: string | null;
          forced_bet_rules?: NonNullable<Json>;
          hand_id: string;
          hero_seat?: number | null;
          id?: string;
          minor_scale?: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          occurred_at?: string | null;
          origin: string;
          owner_id?: string;
          previous_revision_id?: string | null;
          previous_revision_no?: never;
          revision_no: number;
          runout_count?: number | null;
          sealed?: boolean;
          small_blind?: number | null;
          source_offset_minutes?: number | null;
          source_record_id?: string | null;
          source_timezone?: string | null;
          status: Database["public"]["Enums"]["poker_hand_status"];
          tournament_id?: string | null;
        };
        Update: {
          ante?: number | null;
          big_blind?: number | null;
          button_seat?: number | null;
          capacity?: number;
          created_at?: string;
          currency?: string | null;
          forced_bet_rules?: NonNullable<Json>;
          hand_id?: string;
          hero_seat?: number | null;
          id?: string;
          minor_scale?: number | null;
          mode?: Database["public"]["Enums"]["poker_mode"];
          namespace?: string;
          occurred_at?: string | null;
          origin?: string;
          owner_id?: string;
          previous_revision_id?: string | null;
          previous_revision_no?: never;
          revision_no?: number;
          runout_count?: number | null;
          sealed?: boolean;
          small_blind?: number | null;
          source_offset_minutes?: number | null;
          source_record_id?: string | null;
          source_timezone?: string | null;
          status?: Database["public"]["Enums"]["poker_hand_status"];
          tournament_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "hand_revisions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_previous_revision_id_previ_fkey";
            columns: [
              "owner_id",
              "hand_id",
              "previous_revision_id",
              "previous_revision_no",
            ];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "hand_id", "id", "revision_no"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_previous_revision_id_previ_fkey";
            columns: [
              "owner_id",
              "hand_id",
              "previous_revision_id",
              "previous_revision_no",
            ];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "hand_id", "id", "revision_no"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_namespace_tournament_id_fkey";
            columns: ["owner_id", "namespace", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["owner_id", "namespace", "id"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "revision_hero_seat_fk";
            columns: ["owner_id", "id", "hero_seat"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "revision_hero_seat_fk";
            columns: ["owner_id", "id", "hero_seat"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
        ];
      };
      hand_seats: {
        Row: {
          capacity: number;
          dealt_in: boolean | null;
          ending_stack: number | null;
          id: string;
          owner_id: string;
          player_id: string | null;
          position: string | null;
          position_version: string | null;
          revision_id: string;
          seat_index: number;
          starting_stack: number | null;
        };
        ComputedFields: never;
        Insert: {
          capacity: number;
          dealt_in?: boolean | null;
          ending_stack?: number | null;
          id?: string;
          owner_id?: string;
          player_id?: string | null;
          position?: string | null;
          position_version?: string | null;
          revision_id: string;
          seat_index: number;
          starting_stack?: number | null;
        };
        Update: {
          capacity?: number;
          dealt_in?: boolean | null;
          ending_stack?: number | null;
          id?: string;
          owner_id?: string;
          player_id?: string | null;
          position?: string | null;
          position_version?: string | null;
          revision_id?: string;
          seat_index?: number;
          starting_stack?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "hand_seats_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_seats_owner_id_player_id_fkey";
            columns: ["owner_id", "player_id"];
            isOneToOne: false;
            referencedRelation: "player_identities";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_seats_owner_id_revision_id_capacity_fkey";
            columns: ["owner_id", "revision_id", "capacity"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id", "capacity"];
          },
          {
            foreignKeyName: "hand_seats_owner_id_revision_id_capacity_fkey";
            columns: ["owner_id", "revision_id", "capacity"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id", "capacity"];
          },
        ];
      };
      hand_study_notes: {
        Row: {
          body: string;
          event_sequence: number | null;
          hand_id: string;
          id: string;
          owner_id: string;
          revision_id: string;
          sealed: boolean | null;
          street: Database["public"]["Enums"]["poker_street"] | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          event_sequence?: number | null;
          hand_id: string;
          id?: string;
          owner_id?: string;
          revision_id: string;
          sealed?: never;
          street?: Database["public"]["Enums"]["poker_street"] | null;
          updated_at?: string;
        };
        Update: {
          body?: string;
          event_sequence?: number | null;
          hand_id?: string;
          id?: string;
          owner_id?: string;
          revision_id?: string;
          sealed?: never;
          street?: Database["public"]["Enums"]["poker_street"] | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hand_study_notes_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_study_notes_owner_id_hand_id_revision_id_sealed_fkey";
            columns: ["owner_id", "hand_id", "revision_id", "sealed"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "hand_id", "id", "sealed"];
          },
          {
            foreignKeyName: "hand_study_notes_owner_id_hand_id_revision_id_sealed_fkey";
            columns: ["owner_id", "hand_id", "revision_id", "sealed"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "hand_id", "id", "sealed"];
          },
          {
            foreignKeyName: "hand_study_notes_owner_id_revision_id_event_sequence_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "hand_study_notes_owner_id_revision_id_event_sequence_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events_exact";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
        ];
      };
      hand_study_reviews: {
        Row: {
          hand_id: string;
          id: string;
          owner_id: string;
          reviewed_at: string;
          revision_id: string;
          sealed: boolean | null;
        };
        ComputedFields: never;
        Insert: {
          hand_id: string;
          id?: string;
          owner_id?: string;
          reviewed_at?: string;
          revision_id: string;
          sealed?: never;
        };
        Update: {
          hand_id?: string;
          id?: string;
          owner_id?: string;
          reviewed_at?: string;
          revision_id?: string;
          sealed?: never;
        };
        Relationships: [
          {
            foreignKeyName: "hand_study_reviews_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_study_reviews_owner_id_hand_id_revision_id_sealed_fkey";
            columns: ["owner_id", "hand_id", "revision_id", "sealed"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "hand_id", "id", "sealed"];
          },
          {
            foreignKeyName: "hand_study_reviews_owner_id_hand_id_revision_id_sealed_fkey";
            columns: ["owner_id", "hand_id", "revision_id", "sealed"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "hand_id", "id", "sealed"];
          },
        ];
      };
      hands: {
        Row: {
          active_revision_id: string | null;
          active_revision_sealed: boolean | null;
          id: string;
          idempotency_key: string;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          native_hand_id: string | null;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          active_revision_id?: string | null;
          active_revision_sealed?: never;
          id?: string;
          idempotency_key: string;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          native_hand_id?: string | null;
          owner_id?: string;
        };
        Update: {
          active_revision_id?: string | null;
          active_revision_sealed?: never;
          id?: string;
          idempotency_key?: string;
          mode?: Database["public"]["Enums"]["poker_mode"];
          namespace?: string;
          native_hand_id?: string | null;
          owner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hands_active_revision_fk";
            columns: [
              "owner_id",
              "id",
              "active_revision_id",
              "active_revision_sealed",
            ];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "hand_id", "id", "sealed"];
          },
          {
            foreignKeyName: "hands_active_revision_fk";
            columns: [
              "owner_id",
              "id",
              "active_revision_id",
              "active_revision_sealed",
            ];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "hand_id", "id", "sealed"];
          },
          {
            foreignKeyName: "hands_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      hero_mappings: {
        Row: {
          id: string;
          namespace: string;
          owner_id: string;
          player_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          namespace: string;
          owner_id?: string;
          player_id: string;
        };
        Update: {
          id?: string;
          namespace?: string;
          owner_id?: string;
          player_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hero_mappings_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hero_mappings_owner_id_namespace_player_id_fkey";
            columns: ["owner_id", "namespace", "player_id"];
            isOneToOne: true;
            referencedRelation: "player_identities";
            referencedColumns: ["owner_id", "namespace", "id"];
          },
        ];
      };
      import_batch_files: {
        Row: {
          artifact_id: string | null;
          batch_id: string;
          byte_size: number;
          content_sha256: string;
          duplicate_file: boolean;
          file_index: number;
          file_issue: string | null;
          file_name: string;
          id: string;
          next_record: number;
          owner_id: string;
          record_count: number;
          record_offsets: number[] | null;
          source_format: string | null;
          status: string;
          status_counts: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          artifact_id?: string | null;
          batch_id: string;
          byte_size: number;
          content_sha256: string;
          duplicate_file?: boolean;
          file_index: number;
          file_issue?: string | null;
          file_name: string;
          id?: string;
          next_record?: number;
          owner_id?: string;
          record_count?: number;
          record_offsets?: number[] | null;
          source_format?: string | null;
          status?: string;
          status_counts?: NonNullable<Json>;
        };
        Update: {
          artifact_id?: string | null;
          batch_id?: string;
          byte_size?: number;
          content_sha256?: string;
          duplicate_file?: boolean;
          file_index?: number;
          file_issue?: string | null;
          file_name?: string;
          id?: string;
          next_record?: number;
          owner_id?: string;
          record_count?: number;
          record_offsets?: number[] | null;
          source_format?: string | null;
          status?: string;
          status_counts?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "import_batch_files_owner_id_artifact_id_fkey";
            columns: ["owner_id", "artifact_id"];
            isOneToOne: false;
            referencedRelation: "source_artifacts";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_batch_files_owner_id_batch_id_fkey";
            columns: ["owner_id", "batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_batch_files_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      import_batches: {
        Row: {
          checkpoint: string | null;
          created_at: string;
          id: string;
          idempotency_key: string;
          namespace: string;
          owner_id: string;
          requested_parser_version: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          checkpoint?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          namespace: string;
          owner_id?: string;
          requested_parser_version?: string | null;
          status?: string;
        };
        Update: {
          checkpoint?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          namespace?: string;
          owner_id?: string;
          requested_parser_version?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_batches_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      import_diagnostics: {
        Row: {
          code: string;
          id: string;
          import_batch_id: string | null;
          message: string;
          owner_id: string;
          path: string | null;
          revision_id: string | null;
          severity: string;
          source_record_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          id?: string;
          import_batch_id?: string | null;
          message: string;
          owner_id?: string;
          path?: string | null;
          revision_id?: string | null;
          severity: string;
          source_record_id?: string | null;
        };
        Update: {
          code?: string;
          id?: string;
          import_batch_id?: string | null;
          message?: string;
          owner_id?: string;
          path?: string | null;
          revision_id?: string | null;
          severity?: string;
          source_record_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "import_diagnostics_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_diagnostics_owner_id_import_batch_id_fkey";
            columns: ["owner_id", "import_batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_diagnostics_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_diagnostics_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_diagnostics_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      import_file_records: {
        Row: {
          file_id: string;
          id: string;
          owner_id: string;
          record_index: number;
          source_record_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          file_id: string;
          id?: string;
          owner_id?: string;
          record_index: number;
          source_record_id: string;
          status: string;
        };
        Update: {
          file_id?: string;
          id?: string;
          owner_id?: string;
          record_index?: number;
          source_record_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_file_records_owner_id_file_id_fkey";
            columns: ["owner_id", "file_id"];
            isOneToOne: false;
            referencedRelation: "hand_import_file_summary";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_file_records_owner_id_file_id_fkey";
            columns: ["owner_id", "file_id"];
            isOneToOne: false;
            referencedRelation: "import_batch_files";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_file_records_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_file_records_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      live_hand_observations: {
        Row: {
          coverage: string;
          created_at: string;
          hand_id: string;
          id: string;
          observation: NonNullable<Json>;
          owner_id: string;
          request_id: string;
          revision_id: string;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          coverage: string;
          created_at?: string;
          hand_id: string;
          id?: string;
          observation: NonNullable<Json>;
          owner_id?: string;
          request_id: string;
          revision_id: string;
          session_id: string;
        };
        Update: {
          coverage?: string;
          created_at?: string;
          hand_id?: string;
          id?: string;
          observation?: NonNullable<Json>;
          owner_id?: string;
          request_id?: string;
          revision_id?: string;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "live_hand_observations_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "live_hand_observations_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "live_hand_observations_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "live_hand_observations_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "live_hand_observations_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id"];
          },
          {
            foreignKeyName: "live_hand_observations_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: true;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "live_hand_observations_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: true;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "live_hand_observations_owner_id_session_id_fkey";
            columns: ["owner_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "live_session_details";
            referencedColumns: ["owner_id", "session_id"];
          },
        ];
      };
      live_session_details: {
        Row: {
          hero_player_id: string;
          id: string;
          last_request: string | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          owner_id: string;
          session_id: string;
          settings: NonNullable<Json>;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          hero_player_id: string;
          id?: string;
          last_request?: string | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace?: string;
          owner_id?: string;
          session_id: string;
          settings: NonNullable<Json>;
          version?: number;
        };
        Update: {
          hero_player_id?: string;
          id?: string;
          last_request?: string | null;
          mode?: Database["public"]["Enums"]["poker_mode"];
          namespace?: string;
          owner_id?: string;
          session_id?: string;
          settings?: NonNullable<Json>;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "live_session_details_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "live_session_details_owner_id_session_id_hero_player_id_na_fkey";
            columns: [
              "owner_id",
              "session_id",
              "hero_player_id",
              "namespace",
              "mode",
            ];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: [
              "owner_id",
              "id",
              "hero_player_id",
              "namespace",
              "mode",
            ];
          },
        ];
      };
      metric_evidence: {
        Row: {
          calculation_version_id: string;
          coverage: string;
          denominator: number;
          eligibility: string;
          event_sequence: number | null;
          evidence_context: NonNullable<Json>;
          evidence_position: string | null;
          exact_amount: number | null;
          exclusion_reason: string | null;
          id: string;
          metric_key: string;
          numerator: number;
          opportunities: number;
          opportunity_key: string;
          outcome: boolean | null;
          owner_id: string;
          player_id: string;
          revision_id: string;
          seat_index: number;
          supporting_sequences: number[];
        };
        ComputedFields: never;
        Insert: {
          calculation_version_id: string;
          coverage?: string;
          denominator?: number;
          eligibility: string;
          event_sequence?: number | null;
          evidence_context?: NonNullable<Json>;
          evidence_position?: string | null;
          exact_amount?: number | null;
          exclusion_reason?: string | null;
          id?: string;
          metric_key: string;
          numerator?: number;
          opportunities?: number;
          opportunity_key: string;
          outcome?: boolean | null;
          owner_id?: string;
          player_id: string;
          revision_id: string;
          seat_index: number;
          supporting_sequences?: number[];
        };
        Update: {
          calculation_version_id?: string;
          coverage?: string;
          denominator?: number;
          eligibility?: string;
          event_sequence?: number | null;
          evidence_context?: NonNullable<Json>;
          evidence_position?: string | null;
          exact_amount?: number | null;
          exclusion_reason?: string | null;
          id?: string;
          metric_key?: string;
          numerator?: number;
          opportunities?: number;
          opportunity_key?: string;
          outcome?: boolean | null;
          owner_id?: string;
          player_id?: string;
          revision_id?: string;
          seat_index?: number;
          supporting_sequences?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "metric_evidence_owner_id_calculation_version_id_fkey";
            columns: ["owner_id", "calculation_version_id"];
            isOneToOne: false;
            referencedRelation: "calculation_versions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_event_sequence_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_event_sequence_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events_exact";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_seat_index_player_id_fkey";
            columns: ["owner_id", "revision_id", "seat_index", "player_id"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: [
              "owner_id",
              "revision_id",
              "seat_index",
              "player_id",
            ];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_seat_index_player_id_fkey";
            columns: ["owner_id", "revision_id", "seat_index", "player_id"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: [
              "owner_id",
              "revision_id",
              "seat_index",
              "player_id",
            ];
          },
        ];
      };
      metric_revision_runs: {
        Row: {
          calculation_version_id: string;
          finished_at: string;
          id: string;
          issue: string | null;
          owner_id: string;
          revision_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          calculation_version_id: string;
          finished_at?: string;
          id?: string;
          issue?: string | null;
          owner_id?: string;
          revision_id: string;
          status: string;
        };
        Update: {
          calculation_version_id?: string;
          finished_at?: string;
          id?: string;
          issue?: string | null;
          owner_id?: string;
          revision_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "metric_revision_runs_owner_id_calculation_version_id_fkey";
            columns: ["owner_id", "calculation_version_id"];
            isOneToOne: false;
            referencedRelation: "calculation_versions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "metric_revision_runs_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "metric_revision_runs_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "metric_revision_runs_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      observed_cards: {
        Row: {
          byte_from: number | null;
          byte_to: number | null;
          card: string | null;
          first_observed_sequence: number | null;
          id: string;
          owner_id: string;
          revision_id: string;
          runout: number | null;
          seat_index: number | null;
          slot: number;
          source_record_id: string | null;
          visibility: Database["public"]["Enums"]["poker_card_visibility"];
        };
        ComputedFields: never;
        Insert: {
          byte_from?: number | null;
          byte_to?: number | null;
          card?: string | null;
          first_observed_sequence?: number | null;
          id?: string;
          owner_id?: string;
          revision_id: string;
          runout?: number | null;
          seat_index?: number | null;
          slot: number;
          source_record_id?: string | null;
          visibility: Database["public"]["Enums"]["poker_card_visibility"];
        };
        Update: {
          byte_from?: number | null;
          byte_to?: number | null;
          card?: string | null;
          first_observed_sequence?: number | null;
          id?: string;
          owner_id?: string;
          revision_id?: string;
          runout?: number | null;
          seat_index?: number | null;
          slot?: number;
          source_record_id?: string | null;
          visibility?: Database["public"]["Enums"]["poker_card_visibility"];
        };
        Relationships: [
          {
            foreignKeyName: "observed_cards_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "observed_cards_owner_id_revision_id_first_observed_sequenc_fkey";
            columns: ["owner_id", "revision_id", "first_observed_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "observed_cards_owner_id_revision_id_first_observed_sequenc_fkey";
            columns: ["owner_id", "revision_id", "first_observed_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events_exact";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "observed_cards_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "observed_cards_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "observed_cards_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "observed_cards_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "observed_cards_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      player_identities: {
        Row: {
          alias: string | null;
          id: string;
          namespace: string;
          owner_id: string;
          source_key: string;
        };
        ComputedFields: never;
        Insert: {
          alias?: string | null;
          id?: string;
          namespace: string;
          owner_id?: string;
          source_key: string;
        };
        Update: {
          alias?: string | null;
          id?: string;
          namespace?: string;
          owner_id?: string;
          source_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "player_identities_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      player_source_identifiers: {
        Row: {
          id: string;
          identifier: string;
          identifier_kind: string;
          namespace: string;
          owner_id: string;
          player_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          identifier: string;
          identifier_kind: string;
          namespace: string;
          owner_id?: string;
          player_id: string;
        };
        Update: {
          id?: string;
          identifier?: string;
          identifier_kind?: string;
          namespace?: string;
          owner_id?: string;
          player_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "player_source_identifiers_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "player_source_identifiers_owner_id_namespace_player_id_fkey";
            columns: ["owner_id", "namespace", "player_id"];
            isOneToOne: false;
            referencedRelation: "player_identities";
            referencedColumns: ["owner_id", "namespace", "id"];
          },
        ];
      };
      poker_data_generations: {
        Row: {
          generation: string;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          generation: string;
          owner_id: string;
        };
        Update: {
          generation?: string;
          owner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "poker_data_generations_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      poker_data_operations: {
        Row: {
          id: string;
          impact: NonNullable<Json>;
          owner_id: string;
          phase: string;
          removed_hands: number;
          scope: string;
          target: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          impact: NonNullable<Json>;
          owner_id: string;
          phase?: string;
          removed_hands?: number;
          scope: string;
          target?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          impact?: NonNullable<Json>;
          owner_id?: string;
          phase?: string;
          removed_hands?: number;
          scope?: string;
          target?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "poker_data_operations_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pot_awards: {
        Row: {
          amount: number | null;
          id: string;
          owner_id: string;
          pot_id: string;
          revision_id: string;
          runout: number;
          seat_index: number;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          id?: string;
          owner_id?: string;
          pot_id: string;
          revision_id: string;
          runout: number;
          seat_index: number;
        };
        Update: {
          amount?: number | null;
          id?: string;
          owner_id?: string;
          pot_id?: string;
          revision_id?: string;
          runout?: number;
          seat_index?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pot_awards_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_pot_id_fkey";
            columns: ["owner_id", "revision_id", "pot_id"];
            isOneToOne: false;
            referencedRelation: "pots";
            referencedColumns: ["owner_id", "revision_id", "id"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_pot_id_fkey";
            columns: ["owner_id", "revision_id", "pot_id"];
            isOneToOne: false;
            referencedRelation: "pots_exact";
            referencedColumns: ["owner_id", "revision_id", "id"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
        ];
      };
      pot_eligibility: {
        Row: {
          id: string;
          owner_id: string;
          pot_id: string;
          revision_id: string;
          seat_index: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          owner_id?: string;
          pot_id: string;
          revision_id: string;
          seat_index: number;
        };
        Update: {
          id?: string;
          owner_id?: string;
          pot_id?: string;
          revision_id?: string;
          seat_index?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pot_eligibility_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pot_eligibility_owner_id_revision_id_pot_id_fkey";
            columns: ["owner_id", "revision_id", "pot_id"];
            isOneToOne: false;
            referencedRelation: "pots";
            referencedColumns: ["owner_id", "revision_id", "id"];
          },
          {
            foreignKeyName: "pot_eligibility_owner_id_revision_id_pot_id_fkey";
            columns: ["owner_id", "revision_id", "pot_id"];
            isOneToOne: false;
            referencedRelation: "pots_exact";
            referencedColumns: ["owner_id", "revision_id", "id"];
          },
          {
            foreignKeyName: "pot_eligibility_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "pot_eligibility_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
        ];
      };
      pots: {
        Row: {
          attribution: string;
          derivation_version: string | null;
          eligibility_known: boolean;
          fees: number | null;
          gross: number | null;
          id: string;
          owner_id: string;
          pot_index: number;
          rake: number | null;
          revision_id: string;
        };
        ComputedFields: never;
        Insert: {
          attribution?: string;
          derivation_version?: string | null;
          eligibility_known?: boolean;
          fees?: number | null;
          gross?: number | null;
          id?: string;
          owner_id?: string;
          pot_index: number;
          rake?: number | null;
          revision_id: string;
        };
        Update: {
          attribution?: string;
          derivation_version?: string | null;
          eligibility_known?: boolean;
          fees?: number | null;
          gross?: number | null;
          id?: string;
          owner_id?: string;
          pot_index?: number;
          rake?: number | null;
          revision_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pots_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pots_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "pots_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
        };
        Relationships: [];
      };
      saved_report_definitions: {
        Row: {
          created_at: string;
          definition: NonNullable<Json>;
          definition_version: number;
          id: string;
          name: string;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          definition: NonNullable<Json>;
          definition_version: number;
          id?: string;
          name: string;
          owner_id?: string;
        };
        Update: {
          created_at?: string;
          definition?: NonNullable<Json>;
          definition_version?: number;
          id?: string;
          name?: string;
          owner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_report_definitions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      session_hand_memberships: {
        Row: {
          hand_id: string;
          hero_player_id: string;
          id: string;
          manual_override: boolean;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          owner_id: string;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          hand_id: string;
          hero_player_id: string;
          id?: string;
          manual_override?: boolean;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          owner_id?: string;
          session_id: string;
        };
        Update: {
          hand_id?: string;
          hero_player_id?: string;
          id?: string;
          manual_override?: boolean;
          mode?: Database["public"]["Enums"]["poker_mode"];
          namespace?: string;
          owner_id?: string;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_hand_memberships_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_hand_memberships_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "session_hand_memberships_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "session_hand_memberships_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "session_hand_memberships_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id"];
          },
          {
            foreignKeyName: "session_hand_memberships_owner_id_session_id_hero_player_i_fkey";
            columns: [
              "owner_id",
              "session_id",
              "hero_player_id",
              "namespace",
              "mode",
            ];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: [
              "owner_id",
              "id",
              "hero_player_id",
              "namespace",
              "mode",
            ];
          },
        ];
      };
      sessions: {
        Row: {
          currency: string | null;
          ended_at: string | null;
          grouping_version: string | null;
          hero_player_id: string;
          id: string;
          label: string | null;
          minor_scale: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          owner_id: string;
          started_at: string | null;
          timezone: string | null;
          tournament_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          currency?: string | null;
          ended_at?: string | null;
          grouping_version?: string | null;
          hero_player_id: string;
          id?: string;
          label?: string | null;
          minor_scale?: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          owner_id?: string;
          started_at?: string | null;
          timezone?: string | null;
          tournament_id?: string | null;
        };
        Update: {
          currency?: string | null;
          ended_at?: string | null;
          grouping_version?: string | null;
          hero_player_id?: string;
          id?: string;
          label?: string | null;
          minor_scale?: number | null;
          mode?: Database["public"]["Enums"]["poker_mode"];
          namespace?: string;
          owner_id?: string;
          started_at?: string | null;
          timezone?: string | null;
          tournament_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sessions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_owner_id_namespace_hero_player_id_fkey";
            columns: ["owner_id", "namespace", "hero_player_id"];
            isOneToOne: false;
            referencedRelation: "hero_mappings";
            referencedColumns: ["owner_id", "namespace", "player_id"];
          },
          {
            foreignKeyName: "sessions_owner_id_namespace_tournament_id_fkey";
            columns: ["owner_id", "namespace", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["owner_id", "namespace", "id"];
          },
        ];
      };
      source_artifacts: {
        Row: {
          archive_metadata_only: boolean;
          byte_size: number | null;
          content_sha256: string;
          created_at: string;
          declared_format: string | null;
          file_name: string | null;
          id: string;
          import_batch_id: string | null;
          original_bytes: string | null;
          owner_id: string;
          provenance_attestation: string | null;
          storage_path: string | null;
        };
        ComputedFields: never;
        Insert: {
          archive_metadata_only?: boolean;
          byte_size?: number | null;
          content_sha256: string;
          created_at?: string;
          declared_format?: string | null;
          file_name?: string | null;
          id?: string;
          import_batch_id?: string | null;
          original_bytes?: string | null;
          owner_id?: string;
          provenance_attestation?: string | null;
          storage_path?: string | null;
        };
        Update: {
          archive_metadata_only?: boolean;
          byte_size?: number | null;
          content_sha256?: string;
          created_at?: string;
          declared_format?: string | null;
          file_name?: string | null;
          id?: string;
          import_batch_id?: string | null;
          original_bytes?: string | null;
          owner_id?: string;
          provenance_attestation?: string | null;
          storage_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "source_artifacts_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "source_artifacts_owner_id_import_batch_id_fkey";
            columns: ["owner_id", "import_batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      source_records: {
        Row: {
          artifact_id: string;
          byte_from: number | null;
          byte_to: number | null;
          document_pointer: string | null;
          hand_id: string | null;
          id: string;
          observed_metadata: NonNullable<Json>;
          owner_id: string;
          parser: string;
          parser_version: string;
          record_key: string;
          record_sha256: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          artifact_id: string;
          byte_from?: number | null;
          byte_to?: number | null;
          document_pointer?: string | null;
          hand_id?: string | null;
          id?: string;
          observed_metadata?: NonNullable<Json>;
          owner_id?: string;
          parser: string;
          parser_version: string;
          record_key: string;
          record_sha256: string;
          status: string;
        };
        Update: {
          artifact_id?: string;
          byte_from?: number | null;
          byte_to?: number | null;
          document_pointer?: string | null;
          hand_id?: string | null;
          id?: string;
          observed_metadata?: NonNullable<Json>;
          owner_id?: string;
          parser?: string;
          parser_version?: string;
          record_key?: string;
          record_sha256?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "source_records_owner_id_artifact_id_fkey";
            columns: ["owner_id", "artifact_id"];
            isOneToOne: false;
            referencedRelation: "source_artifacts";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "source_records_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "source_records_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "source_records_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "source_records_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "source_records_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id"];
          },
        ];
      };
      study_collection_hands: {
        Row: {
          collection_id: string;
          created_at: string;
          hand_id: string;
          id: string;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          collection_id: string;
          created_at?: string;
          hand_id: string;
          id?: string;
          owner_id?: string;
        };
        Update: {
          collection_id?: string;
          created_at?: string;
          hand_id?: string;
          id?: string;
          owner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "study_collection_hands_owner_id_collection_id_fkey";
            columns: ["owner_id", "collection_id"];
            isOneToOne: false;
            referencedRelation: "study_collections";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "study_collection_hands_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "study_collection_hands_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "study_collection_hands_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "study_collection_hands_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "study_collection_hands_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id"];
          },
        ];
      };
      study_collections: {
        Row: {
          category: string;
          created_at: string;
          id: string;
          name: string;
          notes: string;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          category?: string;
          created_at?: string;
          id?: string;
          name: string;
          notes?: string;
          owner_id?: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string;
          owner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "study_collections_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      study_diagnostic_reviews: {
        Row: {
          basis_fingerprint: string | null;
          collection_id: string | null;
          config_key: string | null;
          configuration: NonNullable<Json>;
          created_at: string;
          definition_version: string;
          id: string;
          metric: string;
          notes: string;
          owner_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          basis_fingerprint?: string | null;
          collection_id?: string | null;
          config_key?: never;
          configuration: NonNullable<Json>;
          created_at?: string;
          definition_version: string;
          id?: string;
          metric: string;
          notes?: string;
          owner_id?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          basis_fingerprint?: string | null;
          collection_id?: string | null;
          config_key?: never;
          configuration?: NonNullable<Json>;
          created_at?: string;
          definition_version?: string;
          id?: string;
          metric?: string;
          notes?: string;
          owner_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "study_diagnostic_reviews_owner_id_collection_id_fkey";
            columns: ["owner_id", "collection_id"];
            isOneToOne: false;
            referencedRelation: "study_collections";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "study_diagnostic_reviews_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tournament_entries: {
        Row: {
          bounties: number | null;
          buy_in: number | null;
          currency: string | null;
          entry_number: number;
          fees: number | null;
          finish: number | null;
          id: string;
          minor_scale: number | null;
          owner_id: string;
          paid_finish: boolean | null;
          payouts: number | null;
          player_id: string;
          refunds: number | null;
          source_record_id: string | null;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          bounties?: number | null;
          buy_in?: number | null;
          currency?: string | null;
          entry_number: number;
          fees?: number | null;
          finish?: number | null;
          id?: string;
          minor_scale?: number | null;
          owner_id?: string;
          paid_finish?: boolean | null;
          payouts?: number | null;
          player_id: string;
          refunds?: number | null;
          source_record_id?: string | null;
          tournament_id: string;
        };
        Update: {
          bounties?: number | null;
          buy_in?: number | null;
          currency?: string | null;
          entry_number?: number;
          fees?: number | null;
          finish?: number | null;
          id?: string;
          minor_scale?: number | null;
          owner_id?: string;
          paid_finish?: boolean | null;
          payouts?: number | null;
          player_id?: string;
          refunds?: number | null;
          source_record_id?: string | null;
          tournament_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tournament_entries_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tournament_entries_owner_id_player_id_fkey";
            columns: ["owner_id", "player_id"];
            isOneToOne: false;
            referencedRelation: "player_identities";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "tournament_entries_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "tournament_entries_owner_id_tournament_id_fkey";
            columns: ["owner_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      tournaments: {
        Row: {
          id: string;
          label: string | null;
          namespace: string;
          native_id: string | null;
          owner_id: string;
          source_offset_minutes: number | null;
          source_timezone: string | null;
          started_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          label?: string | null;
          namespace: string;
          native_id?: string | null;
          owner_id?: string;
          source_offset_minutes?: number | null;
          source_timezone?: string | null;
          started_at?: string | null;
        };
        Update: {
          id?: string;
          label?: string | null;
          namespace?: string;
          native_id?: string | null;
          owner_id?: string;
          source_offset_minutes?: number | null;
          source_timezone?: string | null;
          started_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tournaments_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_notes: {
        Row: {
          body: string;
          created_at: string;
          hand_id: string | null;
          id: string;
          owner_id: string;
          player_id: string | null;
          tags: string[];
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          hand_id?: string | null;
          id?: string;
          owner_id?: string;
          player_id?: string | null;
          tags?: string[];
        };
        Update: {
          body?: string;
          created_at?: string;
          hand_id?: string | null;
          id?: string;
          owner_id?: string;
          player_id?: string | null;
          tags?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "user_notes_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_notes_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "user_notes_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "user_notes_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "user_notes_owner_id_hand_id_fkey";
            columns: ["owner_id", "hand_id"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id"];
          },
          {
            foreignKeyName: "user_notes_owner_id_player_id_fkey";
            columns: ["owner_id", "player_id"];
            isOneToOne: false;
            referencedRelation: "player_identities";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
    };
    Views: {
      poker_analytical_session_dates: {
        Row: {
          id: string;
          label: string | null;
          namespace: string;
          started_at: string | null;
          ended_at: string | null;
          first_recorded: string | null;
          last_recorded: string | null;
          sort_start: string | null;
        };
        Relationships: [];
      };
      analysis_observations: {
        Row: {
          basic_facts: Json | null;
          facts: Json | null;
          hand_id: string;
          revision_id: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      hand_events_exact: {
        Row: {
          all_in: boolean | null;
          byte_from: number | null;
          byte_to: number | null;
          contributed: string | null;
          forced_bet: Database["public"]["Enums"]["poker_forced_bet"] | null;
          id: string;
          kind: Database["public"]["Enums"]["poker_event_kind"];
          owner_id: string;
          raise_to: string | null;
          returned: string | null;
          revision_id: string;
          runout: number | null;
          seat_index: number | null;
          sequence: number;
          source_record_id: string | null;
          street: Database["public"]["Enums"]["poker_street"];
        };
        ComputedFields: never;
        Insert: {
          all_in?: boolean | null;
          byte_from?: number | null;
          byte_to?: number | null;
          contributed?: never;
          forced_bet?: Database["public"]["Enums"]["poker_forced_bet"] | null;
          id?: string | null;
          kind?: Database["public"]["Enums"]["poker_event_kind"] | null;
          owner_id?: string | null;
          raise_to?: never;
          returned?: never;
          revision_id?: string | null;
          runout?: number | null;
          seat_index?: number | null;
          sequence?: number | null;
          source_record_id?: string | null;
          street?: Database["public"]["Enums"]["poker_street"] | null;
        };
        Update: {
          all_in?: boolean | null;
          byte_from?: number | null;
          byte_to?: number | null;
          contributed?: never;
          forced_bet?: Database["public"]["Enums"]["poker_forced_bet"] | null;
          id?: string | null;
          kind?: Database["public"]["Enums"]["poker_event_kind"] | null;
          owner_id?: string | null;
          raise_to?: never;
          returned?: never;
          revision_id?: string | null;
          runout?: number | null;
          seat_index?: number | null;
          sequence?: number | null;
          source_record_id?: string | null;
          street?: Database["public"]["Enums"]["poker_street"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "hand_events_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "hand_events_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "hand_events_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      hand_import_file_summary: {
        Row: {
          accepted: number | null;
          artifact_id: string | null;
          batch_id: string;
          byte_size: number;
          conflict: number | null;
          content_sha256: string;
          duplicate: number | null;
          duplicate_file: boolean;
          file_index: number;
          file_issue: string | null;
          file_name: string;
          id: string;
          next_record: number;
          owner_id: string;
          partial: number | null;
          record_count: number;
          rejected: number | null;
          source_format: string | null;
          status: string;
          unsupported: number | null;
        };
        ComputedFields: never;
        Insert: {
          accepted?: never;
          artifact_id?: string | null;
          batch_id?: string | null;
          byte_size?: number | null;
          conflict?: never;
          content_sha256?: string | null;
          duplicate?: never;
          duplicate_file?: boolean | null;
          file_index?: number | null;
          file_issue?: string | null;
          file_name?: string | null;
          id?: string | null;
          next_record?: number | null;
          owner_id?: string | null;
          partial?: never;
          record_count?: number | null;
          rejected?: never;
          source_format?: string | null;
          status?: string | null;
          unsupported?: never;
        };
        Update: {
          accepted?: never;
          artifact_id?: string | null;
          batch_id?: string | null;
          byte_size?: number | null;
          conflict?: never;
          content_sha256?: string | null;
          duplicate?: never;
          duplicate_file?: boolean | null;
          file_index?: number | null;
          file_issue?: string | null;
          file_name?: string | null;
          id?: string | null;
          next_record?: number | null;
          owner_id?: string | null;
          partial?: never;
          record_count?: number | null;
          rejected?: never;
          source_format?: string | null;
          status?: string | null;
          unsupported?: never;
        };
        Relationships: [
          {
            foreignKeyName: "import_batch_files_owner_id_artifact_id_fkey";
            columns: ["owner_id", "artifact_id"];
            isOneToOne: false;
            referencedRelation: "source_artifacts";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_batch_files_owner_id_batch_id_fkey";
            columns: ["owner_id", "batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "import_batch_files_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      hand_library: {
        Row: {
          big: string | null;
          board: string[] | null;
          board_runouts: number | null;
          capacity: number;
          card_shape: string | null;
          coverage: string | null;
          currency: string | null;
          hero_cards: string[] | null;
          id: string;
          minor_scale: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          native_hand_id: string | null;
          net: string | null;
          net_kind: string | null;
          net_order: number | null;
          note: string | null;
          occurred_at: string | null;
          origin: string;
          owner_id: string;
          position: string | null;
          result: string | null;
          revision_id: string;
          revision_no: number;
          search_text: string | null;
          session_id: string | null;
          session_name: string | null;
          small: string | null;
          stakes: string | null;
          starting_hand: string | null;
          status: Database["public"]["Enums"]["poker_hand_status"];
          tags: string[] | null;
          tournament: string | null;
          tournament_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "hands_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      hand_revisions_exact: {
        Row: {
          ante: string | null;
          big_blind: string | null;
          button_seat: number | null;
          capacity: number;
          created_at: string;
          currency: string | null;
          forced_bet_rules: NonNullable<Json>;
          hand_id: string;
          hero_seat: number | null;
          id: string;
          minor_scale: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          occurred_at: string | null;
          origin: string;
          owner_id: string;
          previous_revision_id: string | null;
          previous_revision_no: number | null;
          revision_no: number;
          runout_count: number | null;
          sealed: boolean;
          small_blind: string | null;
          source_offset_minutes: number | null;
          source_record_id: string | null;
          source_timezone: string | null;
          status: Database["public"]["Enums"]["poker_hand_status"];
          tournament_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ante?: never;
          big_blind?: never;
          button_seat?: number | null;
          capacity?: number | null;
          created_at?: string | null;
          currency?: string | null;
          forced_bet_rules?: Json | null;
          hand_id?: string | null;
          hero_seat?: number | null;
          id?: string | null;
          minor_scale?: number | null;
          mode?: Database["public"]["Enums"]["poker_mode"] | null;
          namespace?: string | null;
          occurred_at?: string | null;
          origin?: string | null;
          owner_id?: string | null;
          previous_revision_id?: string | null;
          previous_revision_no?: number | null;
          revision_no?: number | null;
          runout_count?: number | null;
          sealed?: boolean | null;
          small_blind?: never;
          source_offset_minutes?: number | null;
          source_record_id?: string | null;
          source_timezone?: string | null;
          status?: Database["public"]["Enums"]["poker_hand_status"] | null;
          tournament_id?: string | null;
        };
        Update: {
          ante?: never;
          big_blind?: never;
          button_seat?: number | null;
          capacity?: number | null;
          created_at?: string | null;
          currency?: string | null;
          forced_bet_rules?: Json | null;
          hand_id?: string | null;
          hero_seat?: number | null;
          id?: string | null;
          minor_scale?: number | null;
          mode?: Database["public"]["Enums"]["poker_mode"] | null;
          namespace?: string | null;
          occurred_at?: string | null;
          origin?: string | null;
          owner_id?: string | null;
          previous_revision_id?: string | null;
          previous_revision_no?: number | null;
          revision_no?: number | null;
          runout_count?: number | null;
          sealed?: boolean | null;
          small_blind?: never;
          source_offset_minutes?: number | null;
          source_record_id?: string | null;
          source_timezone?: string | null;
          status?: Database["public"]["Enums"]["poker_hand_status"] | null;
          tournament_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "hand_revisions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "hand_library";
            referencedColumns: ["owner_id", "id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "hands";
            referencedColumns: ["owner_id", "id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "replay_library";
            referencedColumns: ["owner_id", "id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_namespace_mode_fkey";
            columns: ["owner_id", "hand_id", "namespace", "mode"];
            isOneToOne: false;
            referencedRelation: "statistics_active_hands";
            referencedColumns: ["owner_id", "hand_id", "namespace", "mode"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_previous_revision_id_previ_fkey";
            columns: [
              "owner_id",
              "hand_id",
              "previous_revision_id",
              "previous_revision_no",
            ];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "hand_id", "id", "revision_no"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_hand_id_previous_revision_id_previ_fkey";
            columns: [
              "owner_id",
              "hand_id",
              "previous_revision_id",
              "previous_revision_no",
            ];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "hand_id", "id", "revision_no"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_namespace_tournament_id_fkey";
            columns: ["owner_id", "namespace", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["owner_id", "namespace", "id"];
          },
          {
            foreignKeyName: "hand_revisions_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "revision_hero_seat_fk";
            columns: ["owner_id", "id", "hero_seat"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "revision_hero_seat_fk";
            columns: ["owner_id", "id", "hero_seat"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
        ];
      };
      hand_seats_exact: {
        Row: {
          capacity: number;
          dealt_in: boolean | null;
          ending_stack: string | null;
          id: string;
          owner_id: string;
          player_id: string | null;
          position: string | null;
          position_version: string | null;
          revision_id: string;
          seat_index: number;
          starting_stack: string | null;
        };
        ComputedFields: never;
        Insert: {
          capacity?: number | null;
          dealt_in?: boolean | null;
          ending_stack?: never;
          id?: string | null;
          owner_id?: string | null;
          player_id?: string | null;
          position?: string | null;
          position_version?: string | null;
          revision_id?: string | null;
          seat_index?: number | null;
          starting_stack?: never;
        };
        Update: {
          capacity?: number | null;
          dealt_in?: boolean | null;
          ending_stack?: never;
          id?: string | null;
          owner_id?: string | null;
          player_id?: string | null;
          position?: string | null;
          position_version?: string | null;
          revision_id?: string | null;
          seat_index?: number | null;
          starting_stack?: never;
        };
        Relationships: [
          {
            foreignKeyName: "hand_seats_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hand_seats_owner_id_player_id_fkey";
            columns: ["owner_id", "player_id"];
            isOneToOne: false;
            referencedRelation: "player_identities";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "hand_seats_owner_id_revision_id_capacity_fkey";
            columns: ["owner_id", "revision_id", "capacity"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id", "capacity"];
          },
          {
            foreignKeyName: "hand_seats_owner_id_revision_id_capacity_fkey";
            columns: ["owner_id", "revision_id", "capacity"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id", "capacity"];
          },
        ];
      };
      live_recent_hands: {
        Row: {
          created_at: string;
          hand_id: string;
          observation: NonNullable<Json>;
          revision_id: string;
          session_id: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      metric_evidence_exact: {
        Row: {
          calculation_version_id: string;
          eligibility: string;
          event_sequence: number | null;
          exact_amount: string | null;
          exclusion_reason: string | null;
          id: string;
          metric_key: string;
          opportunity_key: string;
          outcome: boolean | null;
          owner_id: string;
          player_id: string;
          revision_id: string;
          seat_index: number;
        };
        ComputedFields: never;
        Insert: {
          calculation_version_id?: string | null;
          eligibility?: string | null;
          event_sequence?: number | null;
          exact_amount?: never;
          exclusion_reason?: string | null;
          id?: string | null;
          metric_key?: string | null;
          opportunity_key?: string | null;
          outcome?: boolean | null;
          owner_id?: string | null;
          player_id?: string | null;
          revision_id?: string | null;
          seat_index?: number | null;
        };
        Update: {
          calculation_version_id?: string | null;
          eligibility?: string | null;
          event_sequence?: number | null;
          exact_amount?: never;
          exclusion_reason?: string | null;
          id?: string | null;
          metric_key?: string | null;
          opportunity_key?: string | null;
          outcome?: boolean | null;
          owner_id?: string | null;
          player_id?: string | null;
          revision_id?: string | null;
          seat_index?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "metric_evidence_owner_id_calculation_version_id_fkey";
            columns: ["owner_id", "calculation_version_id"];
            isOneToOne: false;
            referencedRelation: "calculation_versions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_event_sequence_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_event_sequence_fkey";
            columns: ["owner_id", "revision_id", "event_sequence"];
            isOneToOne: false;
            referencedRelation: "hand_events_exact";
            referencedColumns: ["owner_id", "revision_id", "sequence"];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_seat_index_player_id_fkey";
            columns: ["owner_id", "revision_id", "seat_index", "player_id"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: [
              "owner_id",
              "revision_id",
              "seat_index",
              "player_id",
            ];
          },
          {
            foreignKeyName: "metric_evidence_owner_id_revision_id_seat_index_player_id_fkey";
            columns: ["owner_id", "revision_id", "seat_index", "player_id"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: [
              "owner_id",
              "revision_id",
              "seat_index",
              "player_id",
            ];
          },
        ];
      };
      pot_awards_exact: {
        Row: {
          amount: string | null;
          id: string;
          owner_id: string;
          pot_id: string;
          revision_id: string;
          runout: number;
          seat_index: number;
        };
        ComputedFields: never;
        Insert: {
          amount?: never;
          id?: string | null;
          owner_id?: string | null;
          pot_id?: string | null;
          revision_id?: string | null;
          runout?: number | null;
          seat_index?: number | null;
        };
        Update: {
          amount?: never;
          id?: string | null;
          owner_id?: string | null;
          pot_id?: string | null;
          revision_id?: string | null;
          runout?: number | null;
          seat_index?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "pot_awards_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_pot_id_fkey";
            columns: ["owner_id", "revision_id", "pot_id"];
            isOneToOne: false;
            referencedRelation: "pots";
            referencedColumns: ["owner_id", "revision_id", "id"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_pot_id_fkey";
            columns: ["owner_id", "revision_id", "pot_id"];
            isOneToOne: false;
            referencedRelation: "pots_exact";
            referencedColumns: ["owner_id", "revision_id", "id"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
          {
            foreignKeyName: "pot_awards_owner_id_revision_id_seat_index_fkey";
            columns: ["owner_id", "revision_id", "seat_index"];
            isOneToOne: false;
            referencedRelation: "hand_seats_exact";
            referencedColumns: ["owner_id", "revision_id", "seat_index"];
          },
        ];
      };
      pots_exact: {
        Row: {
          attribution: string;
          derivation_version: string | null;
          eligibility_known: boolean;
          fees: string | null;
          gross: string | null;
          id: string;
          owner_id: string;
          pot_index: number;
          rake: string | null;
          revision_id: string;
        };
        ComputedFields: never;
        Insert: {
          attribution?: string | null;
          derivation_version?: string | null;
          eligibility_known?: boolean | null;
          fees?: never;
          gross?: never;
          id?: string | null;
          owner_id?: string | null;
          pot_index?: number | null;
          rake?: never;
          revision_id?: string | null;
        };
        Update: {
          attribution?: string | null;
          derivation_version?: string | null;
          eligibility_known?: boolean | null;
          fees?: never;
          gross?: never;
          id?: string | null;
          owner_id?: string | null;
          pot_index?: number | null;
          rake?: never;
          revision_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pots_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pots_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "pots_owner_id_revision_id_fkey";
            columns: ["owner_id", "revision_id"];
            isOneToOne: false;
            referencedRelation: "hand_revisions_exact";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      replay_library: {
        Row: {
          big: string | null;
          board: string[] | null;
          board_runouts: number | null;
          capacity: number;
          card_shape: string | null;
          coverage: string | null;
          currency: string | null;
          hero_cards: string[] | null;
          id: string;
          minor_scale: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          native_hand_id: string | null;
          net: string | null;
          net_kind: string | null;
          net_order: number | null;
          note: string | null;
          observed_streets: string[] | null;
          occurred_at: string | null;
          origin: string;
          owner_id: string;
          position: string | null;
          result: string | null;
          reviewed_at: string | null;
          revision_id: string;
          revision_no: number;
          search_text: string | null;
          session_id: string | null;
          session_name: string | null;
          small: string | null;
          stakes: string | null;
          starting_hand: string | null;
          status: Database["public"]["Enums"]["poker_hand_status"];
          tags: string[] | null;
          tournament: string | null;
          tournament_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "hands_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      statistics_active_hands: {
        Row: {
          big_blind: number | null;
          capacity: number;
          coverage: string | null;
          currency: string | null;
          hand_id: string;
          hero_seat: number | null;
          minor_scale: number | null;
          mode: Database["public"]["Enums"]["poker_mode"];
          namespace: string;
          observation: Json | null;
          observed_metadata: Json | null;
          occurred_at: string | null;
          owner_id: string;
          revision_id: string;
          session_id: string | null;
          small_blind: number | null;
          source_kind: string | null;
          source_record_id: string | null;
          tournament_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "hands_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tournament_entries_exact: {
        Row: {
          bounties: string | null;
          buy_in: string | null;
          currency: string | null;
          entry_number: number;
          fees: string | null;
          finish: number | null;
          id: string;
          minor_scale: number | null;
          owner_id: string;
          paid_finish: boolean | null;
          payouts: string | null;
          player_id: string;
          refunds: string | null;
          source_record_id: string | null;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          bounties?: never;
          buy_in?: never;
          currency?: string | null;
          entry_number?: number | null;
          fees?: never;
          finish?: number | null;
          id?: string | null;
          minor_scale?: number | null;
          owner_id?: string | null;
          paid_finish?: boolean | null;
          payouts?: never;
          player_id?: string | null;
          refunds?: never;
          source_record_id?: string | null;
          tournament_id?: string | null;
        };
        Update: {
          bounties?: never;
          buy_in?: never;
          currency?: string | null;
          entry_number?: number | null;
          fees?: never;
          finish?: number | null;
          id?: string | null;
          minor_scale?: number | null;
          owner_id?: string | null;
          paid_finish?: boolean | null;
          payouts?: never;
          player_id?: string | null;
          refunds?: never;
          source_record_id?: string | null;
          tournament_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tournament_entries_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tournament_entries_owner_id_player_id_fkey";
            columns: ["owner_id", "player_id"];
            isOneToOne: false;
            referencedRelation: "player_identities";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "tournament_entries_owner_id_source_record_id_fkey";
            columns: ["owner_id", "source_record_id"];
            isOneToOne: false;
            referencedRelation: "source_records";
            referencedColumns: ["owner_id", "id"];
          },
          {
            foreignKeyName: "tournament_entries_owner_id_tournament_id_fkey";
            columns: ["owner_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
    };
    Functions: {
      advance_poker_data_operation: {
        Args: { p_operation: string };
        Returns: Json;
      };
      all_in_candidate: {
        Args: { p_owner: string; p_revision: string };
        Returns: boolean;
      };
      all_in_population: {
        Args: { p_filters: Json };
        Returns: {
          actual: string;
          adjusted_micro: string;
          award: string;
          contenders: number;
          coverage: string;
          day: string;
          definition: string;
          delta_micro: string;
          engine: string;
          equity_d: string;
          equity_n: string;
          expected_micro: string;
          fingerprint: string;
          hand_id: string;
          method: string;
          native_id: string;
          outcomes: number;
          position_name: string;
          reason: string;
          revision_id: string;
          samples: number;
          seed: number;
          sequence: number;
          source: string;
          stakes: string;
          stamp: string;
          standard_error: string;
          starting: string;
          status: string;
          street: string;
          unit: string;
        }[];
      };
      all_in_queue: {
        Args: { p_limit: number; p_retry: boolean };
        Returns: {
          coverage: string;
          hand_id: string;
          observation: Json;
          observed_metadata: Json;
          revision_id: string;
        }[];
      };
      all_in_report: {
        Args: { p_filters: Json; p_group: string };
        Returns: Json;
      };
      all_in_report_rows: {
        Args: { p_filters: Json; p_limit: number; p_offset: number };
        Returns: Json;
      };
      analysis_board: {
        Args: { p_cards: string[]; p_size: number };
        Returns: Json;
      };
      analysis_matches: {
        Args: { p_data: Json; p_depth?: number; p_node: Json };
        Returns: boolean;
      };
      analysis_membership: {
        Args: { p_a: Json; p_b: Json; p_cap: number; p_cash?: boolean };
        Returns: {
          a: boolean;
          b: boolean;
          facts: Json;
          hand_id: string;
          revision_id: string;
        }[];
      };
      analysis_metric: {
        Args: { p_facts: Json; p_key: string; p_sample: string };
        Returns: {
          anchor: number;
          d: number;
          denominator_anchor: number;
          n: number;
          observed: boolean;
          opportunities: number;
          reason: string;
          unit: string;
        }[];
      };
      analysis_prefilter: {
        Args: { p_depth?: number; p_node: Json };
        Returns: Json;
      };
      analysis_rate_keys: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      analysis_report: {
        Args: {
          p_config: Json;
          p_drill?: Json;
          p_limit?: number;
          p_offset?: number;
          p_rows_only?: boolean;
        };
        Returns: Json;
      };
      analysis_sequence: {
        Args: { p_consecutive: boolean; p_events: Json; p_steps: Json };
        Returns: boolean;
      };
      analysis_validate_filter: {
        Args: { p_depth?: number; p_node: Json };
        Returns: number;
      };
      archive_attach_original: {
        Args: { p_bytes: string; p_hash: string };
        Returns: undefined;
      };
      archive_base_snapshot: { Args: { p_originals?: boolean }; Returns: Json };
      archive_hand_csv: { Args: Record<PropertyKey, never>; Returns: Json };
      archive_ready: {
        Args: {
          p_count: number;
          p_fingerprint: string;
          p_id: string;
          p_summary: Json;
        };
        Returns: undefined;
      };
      archive_snapshot: { Args: { p_originals?: boolean }; Returns: Json };
      archive_snapshot_before_diagnostics: {
        Args: { p_originals?: boolean };
        Returns: Json;
      };
      archive_stage: {
        Args: {
          p_fingerprint: string;
          p_id: string;
          p_part: number;
          p_payload: Json;
        };
        Returns: undefined;
      };
      archive_start: { Args: { p_size: number }; Returns: string };
      archive_step: {
        Args: { p_expected: number; p_id: string };
        Returns: {
          chunk_count: number;
          created_at: string;
          fingerprint: string | null;
          id: string;
          last_accessed: string;
          next_chunk: number;
          owner_id: string;
          results: NonNullable<Json>;
          size: number;
          staged_bytes: number;
          state: string;
          summary: NonNullable<Json>;
        };
        SetofOptions: {
          from: "*";
          to: "archive_restore_jobs";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      delete_hand_library_hand: {
        Args: { p_expected: string; p_hand: string };
        Returns: undefined;
      };
      finance_bounds: { Args: { p_filters: Json }; Returns: Json };
      finance_curve: { Args: { p_rows: Json }; Returns: Json };
      finance_hand_report: {
        Args: {
          p_filters: Json;
          p_group: string;
          p_measure: string;
          p_period: string;
        };
        Returns: Json;
      };
      finance_hand_rows: {
        Args: { p_filters: Json; p_limit: number; p_offset: number };
        Returns: {
          coverage: string;
          id: string;
          native_id: string;
          net: string;
          occurred_at: string;
          reported: string;
          revision_id: string;
          source: string;
          state: string;
          unit: string;
        }[];
      };
      finance_minor: {
        Args: { p_scale: number; p_value: string };
        Returns: number;
      };
      finance_session_detail: {
        Args: { p_id: string; p_offset: number; p_zone: string };
        Returns: Json;
      };
      finance_session_export: { Args: { p_filters: Json }; Returns: Json };
      finance_session_report: {
        Args: {
          p_filters: Json;
          p_group: string;
          p_offset: number;
          p_period: string;
        };
        Returns: Json;
      };
      finance_sessions: {
        Args: { p_filters: Json };
        Returns: {
          before: number;
          bounties: number;
          coverage: string[];
          day: string;
          eligible: number;
          ended_at: string;
          expenses: number;
          fees: number;
          id: string;
          invested: number;
          label: string;
          mode: string;
          net: number;
          recorded: number;
          refunds: number;
          returned: number;
          rewards: number;
          sec: number;
          settings: Json;
          source: string;
          stake: string;
          started_at: string;
          status: string;
          tips: number;
          unit: string;
        }[];
      };
      hand_import_offsets: {
        Args: { p_file: string; p_start: number };
        Returns: number[];
      };
      apply_import_record_recovery: {
        Args: {
          p_source_id: string;
          p_expected: string | null;
          p_source: Json;
          p_evidence: Json;
          p_players: Json;
          p_tournament: string | null;
        };
        Returns: string;
      };
      retry_import_evidence: { Args: { p_batch: string }; Returns: undefined };
      group_imported_hands: { Args: { p_batch?: string }; Returns: string[] };
      historical_study_queue: {
        Args: {
          p_bucket: string;
          p_filters: Json;
          p_limit: number;
          p_metric: string;
          p_offset: number;
          p_review: string;
          p_sort: string;
          p_version: string;
        };
        Returns: Json;
      };
      import_all_in_pending: {
        Args: {
          p_batch: string;
          p_limit: number;
          p_engine: string;
          p_definition: string;
        };
        Returns: {
          hand_id: string;
          revision_id: string;
          coverage: string;
          observed_metadata: Json;
          observation: Json;
        }[];
      };
      poker_scoped_hand_library: {
        Args: { p_filters: Json };
        Returns: Database["public"]["Views"]["hand_library"]["Row"][];
        SetofOptions: {
          from: "*";
          to: "hand_library";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      poker_recorded_clock: { Args: { p_source: string }; Returns: string };
      poker_assessment_evidence: {
        Args: { p_a: Json; p_b?: Json };
        Returns: Json;
      };
      poker_analytical_sessions: {
        Args: { p_filters: Json; p_offset: number; p_sort: string };
        Returns: Json;
      };
      poker_latest_analytical_session: {
        Args: never;
        Returns: string;
      };
      poker_workspace_overview: {
        Args: { p_filters: Json; p_measure: string };
        Returns: Json;
      };
      import_first_results: {
        Args: { p_batch: string; p_core: string; p_advanced: string };
        Returns: Json;
      };
      import_statistics_pending: {
        Args: { p_batch: string; p_limit: number; p_version: string };
        Returns: {
          coverage: string;
          hand_id: string;
          observation: Json;
          observed_metadata: Json;
          revision_id: string;
          source_record_id: string;
        }[];
      };
      original_cleanup_allowed: { Args: { p_path: string }; Returns: boolean };
      persist_all_in_adjustment: {
        Args: { p_payload: string; p_signature: string };
        Returns: boolean;
      };
      persist_core_statistics: {
        Args: {
          p_issue?: string;
          p_revision: string;
          p_rows: Json;
          p_version: string;
        };
        Returns: undefined;
      };
      persist_hand_import_record: {
        Args: {
          p_evidence?: Json;
          p_file: string;
          p_index: number;
          p_players?: Json;
          p_source: Json;
          p_tournament?: string;
        };
        Returns: undefined;
      };
      persist_hand_import_window: {
        Args: { p_file: string; p_rows: Json; p_start: number };
        Returns: undefined;
      };
      persist_import_statistics_window: {
        Args: { p_version: string; p_work: Json };
        Returns: number;
      };
      poker_abandoned_originals: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      poker_data_available: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      poker_data_preview: {
        Args: { p_scope?: string; p_target?: string };
        Returns: Json;
      };
      poker_import_capacity: {
        Args: { p_watermark: number };
        Returns: boolean;
      };
      poker_revision_graphs: { Args: { p_revisions: string[] }; Returns: Json };
      prepare_hand_import_file: {
        Args: {
          p_count: number;
          p_file: string;
          p_format: string;
          p_issue?: string;
        };
        Returns: undefined;
      };
      prepare_indexed_hand_import: {
        Args: {
          p_file: string;
          p_format: string;
          p_issue?: string;
          p_offsets: number[];
        };
        Returns: undefined;
      };
      publish_poker_revision: {
        Args: {
          p_evidence: Json;
          p_expected?: string;
          p_players?: Json;
          p_tournament?: string;
        };
        Returns: string;
      };
      refresh_hand_import: { Args: { p_batch: string }; Returns: undefined };
      replay_evidence_queue: {
        Args: {
          p_bucket: string;
          p_filters: Json;
          p_limit: number;
          p_metric: string;
          p_offset: number;
          p_player: string;
          p_version: string;
        };
        Returns: Json;
      };
      resolve_hand_library_conflict: {
        Args: {
          p_decision: string;
          p_evidence?: Json;
          p_expected: string;
          p_players?: Json;
          p_source: string;
          p_tournament?: string;
        };
        Returns: string;
      };
      reuse_import_records: { Args: { p_file: string }; Returns: number };
      save_live_hand: {
        Args: {
          p_evidence: Json;
          p_expected: string;
          p_observation: Json;
          p_request: string;
          p_session: string;
          p_version: number;
        };
        Returns: string;
      };
      set_hand_library_note: {
        Args: { p_body: string; p_hand: string; p_tags: string[] };
        Returns: undefined;
      };
      set_hand_library_session: {
        Args: { p_hand: string; p_session?: string };
        Returns: undefined;
      };
      set_study_observation: {
        Args: {
          p_body: string;
          p_hand: string;
          p_revision: string;
          p_sequence: number;
          p_street: Database["public"]["Enums"]["poker_street"];
        };
        Returns: undefined;
      };
      set_study_review: {
        Args: { p_hand: string; p_reviewed: boolean; p_revision: string };
        Returns: undefined;
      };
      start_hand_import: {
        Args: { p_files: Json; p_id: string };
        Returns: string;
      };
      start_live_session: {
        Args: {
          p_id: string;
          p_mode: Database["public"]["Enums"]["poker_mode"];
          p_settings: Json;
        };
        Returns: undefined;
      };
      start_poker_data_operation: {
        Args: {
          p_confirmation: string;
          p_preview: Json;
          p_scope: string;
          p_target: string;
        };
        Returns: string;
      };
      statistics_drill: {
        Args: {
          p_bucket: string;
          p_filters: Json;
          p_metric: string;
          p_offset?: number;
          p_version: string;
        };
        Returns: {
          denominator: string;
          hand_id: string;
          numerator: string;
          outcome: string;
          revision_id: string;
          seat_index: number;
          supporting_sequences: number[];
        }[];
      };
      statistics_drill_matches: {
        Args: {
          p_bucket: string;
          p_filters: Json;
          p_metric: string;
          p_version: string;
        };
        Returns: {
          denominator: string;
          hand_id: string;
          numerator: string;
          opportunity_key: string;
          outcome: string;
          revision_id: string;
          seat_index: number;
          supporting_sequences: number[];
        }[];
      };
      statistics_pending: {
        Args: { p_limit?: number; p_version: string };
        Returns: {
          coverage: string;
          hand_id: string;
          observation: Json;
          observed_metadata: Json;
          revision_id: string;
          source_record_id: string;
        }[];
      };
      statistics_population: {
        Args: { p_filters: Json; p_version: string };
        Returns: {
          big_blind: number;
          coverage: string;
          currency: string;
          hand_id: string;
          minor_scale: number;
          owner_id: string;
          player_id: string;
          revision_id: string;
          seat_index: number;
          state: string;
          tournament_id: string;
          version_id: string;
        }[];
      };
      statistics_scoped_population: {
        Args: { p_filters: Json; p_version: string };
        Returns: {
          big_blind: number;
          coverage: string;
          currency: string;
          hand_id: string;
          minor_scale: number;
          owner_id: string;
          player_id: string;
          revision_id: string;
          seat_index: number;
          state: string;
          tournament_id: string;
          version_id: string;
        }[];
      };
      statistics_totals: {
        Args: { p_filters: Json; p_version: string };
        Returns: Json;
      };
      study_diagnostics: {
        Args: { p_a: Json; p_b: Json; p_metrics: string[] };
        Returns: Json;
      };
      study_hand_matches: {
        Args: { p_filters: Json; p_subject: string };
        Returns: {
          coverage: string;
          hand_id: string;
          mode: string;
          native_id: string;
          occurred_at: string;
          position: string;
          revision_id: string;
          seat_index: number;
          starting: string;
        }[];
      };
      study_hands: {
        Args: { p_filters: Json; p_offset: number; p_subject: string };
        Returns: {
          coverage: string;
          hand_id: string;
          mode: string;
          native_id: string;
          occurred_at: string;
          position: string;
          revision_id: string;
          seat_index: number;
          starting: string;
        }[];
      };
      player_analytics_directory: {
        Args: {
          p_filters: Json;
          p_query: string;
          p_role: string;
          p_sort: string;
          p_min: number;
          p_offset: number;
        };
        Returns: Json;
      };
      player_encounters: {
        Args: { p_filters: Json; p_player: string; p_bucket: string };
        Returns: Json;
      };
      player_study_identity: { Args: { p_key: string }; Returns: boolean };
      study_players: {
        Args: {
          p_filters: Json;
          p_offset: number;
          p_query: string;
          p_role: string;
          p_sort: string;
        };
        Returns: {
          alias: string;
          coverage: string[];
          eligible: string;
          first_seen: string;
          hero: boolean;
          id: string;
          last_seen: string;
          modes: string[];
          namespace: string;
          pending: string;
          recorded: string;
          source_key: string;
          sources: string[];
        }[];
      };
      study_population: {
        Args: { p_filters: Json; p_subjects: string[] };
        Returns: {
          advanced_id: string;
          advanced_state: string;
          big_blind: number;
          card_coverage: string;
          core_id: string;
          core_state: string;
          coverage: string;
          hand_id: string;
          mode: string;
          occurred_at: string;
          owner_id: string;
          player_id: string;
          position: string;
          revision_id: string;
          seat_index: number;
          source_kind: string;
          starting: string;
          subject: string;
          unit: string;
        }[];
      };
      study_report: {
        Args: {
          p_dimension: string;
          p_filters: Json;
          p_keys: string[];
          p_subjects: string[];
        };
        Returns: Json;
      };
      study_save_diagnostic: {
        Args: { p_config: Json; p_fingerprint: string; p_metric: string };
        Returns: string;
      };
      update_live_session: {
        Args: {
          p_end: boolean;
          p_request: string;
          p_session: string;
          p_settings: Json;
          p_version: number;
        };
        Returns: undefined;
      };
    };
    Enums: {
      poker_card_visibility: "known" | "unknown" | "withheld";
      poker_event_kind:
        | "post"
        | "check"
        | "fold"
        | "call"
        | "bet"
        | "raise"
        | "all_in"
        | "return"
        | "deal"
        | "show"
        | "muck";
      poker_forced_bet:
        | "small_blind"
        | "big_blind"
        | "ante"
        | "straddle"
        | "dead_blind"
        | "other"
        | "posted_blind";
      poker_hand_status: "complete" | "partial" | "incomplete";
      poker_mode: "cash" | "tournament";
      poker_street:
        "preflop" | "flop" | "turn" | "river" | "showdown" | "settlement";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      poker_card_visibility: ["known", "unknown", "withheld"],
      poker_event_kind: [
        "post",
        "check",
        "fold",
        "call",
        "bet",
        "raise",
        "all_in",
        "return",
        "deal",
        "show",
        "muck",
      ],
      poker_forced_bet: [
        "small_blind",
        "big_blind",
        "ante",
        "straddle",
        "dead_blind",
        "other",
        "posted_blind",
      ],
      poker_hand_status: ["complete", "partial", "incomplete"],
      poker_mode: ["cash", "tournament"],
      poker_street: [
        "preflop",
        "flop",
        "turn",
        "river",
        "showdown",
        "settlement",
      ],
    },
  },
} as const;
