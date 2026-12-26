CREATE OR REPLACE FUNCTION public.guard_chat_message_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user = 'service_role'
     AND current_setting('app.zamantarlik_guest_transfer', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_id <> OLD.sender_id
     OR NEW.room_id <> OLD.room_id
     OR NEW.sender_display_name <> OLD.sender_display_name
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Chat identity, room and timestamp cannot be changed.';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.transfer_guest_data(
  p_guest_id uuid,
  p_member_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_guest_anonymous boolean;
  v_member_anonymous boolean;
  v_counts jsonb := '{}'::jsonb;
  v_count integer;
BEGIN
  IF p_guest_id IS NULL OR p_member_id IS NULL OR p_guest_id = p_member_id THEN
    RAISE EXCEPTION 'Geçersiz hesap aktarım isteği.';
  END IF;

  SELECT is_anonymous INTO v_guest_anonymous
  FROM auth.users WHERE id = p_guest_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Misafir hesabı bulunamadı.';
  END IF;

  SELECT is_anonymous INTO v_member_anonymous
  FROM auth.users WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kalıcı üyelik bulunamadı.';
  END IF;

  IF v_guest_anonymous IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Kaynak hesap misafir hesabı değil.';
  END IF;
  IF v_member_anonymous IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Hedef hesap kalıcı üyelik değil.';
  END IF;

  PERFORM set_config('app.zamantarlik_guest_transfer', 'on', true);

  UPDATE public.memories SET owner_id = p_member_id WHERE owner_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('memories', v_count);

  UPDATE public.special_dates SET owner_id = p_member_id WHERE owner_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('special_dates', v_count);

  UPDATE public.dreams SET owner_id = p_member_id WHERE owner_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('dreams', v_count);

  UPDATE public.future_letter_index SET owner_id = p_member_id WHERE owner_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('future_letter_index', v_count);

  UPDATE public.future_letters SET owner_id = p_member_id WHERE owner_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('future_letters', v_count);

  UPDATE public.profiles target
  SET display_name = CASE
        WHEN target.display_name = 'Zamantarlık üyesi' THEN source.display_name
        ELSE target.display_name
      END,
      bio = CASE WHEN target.bio = '' THEN source.bio ELSE target.bio END,
      updated_at = now()
  FROM public.profiles source
  WHERE source.id = p_guest_id AND target.id = p_member_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('profile_merged', v_count);

  UPDATE public.content_shares
  SET owner_id = CASE WHEN owner_id = p_guest_id THEN p_member_id ELSE owner_id END,
      grantee_id = CASE WHEN grantee_id = p_guest_id THEN p_member_id ELSE grantee_id END
  WHERE owner_id = p_guest_id OR grantee_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('content_shares', v_count);

  UPDATE public.community_posts SET author_id = p_member_id WHERE author_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('community_posts', v_count);

  UPDATE public.content_reports SET reporter_id = p_member_id WHERE reporter_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('content_reports', v_count);

  UPDATE public.chat_rooms SET created_by = p_member_id WHERE created_by = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('chat_rooms', v_count);

  UPDATE public.chat_room_members target
  SET member_role = CASE WHEN source.member_role = 'owner' THEN 'owner' ELSE target.member_role END,
      joined_at = LEAST(target.joined_at, source.joined_at)
  FROM public.chat_room_members source
  WHERE source.user_id = p_guest_id
    AND target.user_id = p_member_id
    AND target.room_id = source.room_id;

  DELETE FROM public.chat_room_members source
  USING public.chat_room_members target
  WHERE source.user_id = p_guest_id
    AND target.user_id = p_member_id
    AND target.room_id = source.room_id;

  UPDATE public.chat_room_members SET user_id = p_member_id WHERE user_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('chat_room_members', v_count);

  UPDATE public.chat_messages SET sender_id = p_member_id WHERE sender_id = p_guest_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('chat_messages', v_count);

  RETURN v_counts;
END;
$function$;

REVOKE ALL ON FUNCTION public.transfer_guest_data(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_guest_data(uuid, uuid) TO service_role;
