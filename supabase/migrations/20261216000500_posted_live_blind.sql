-- Preserve an additional live big-blind-sized post separately from the standard BB.
alter type public.poker_forced_bet add value 'posted_blind';
