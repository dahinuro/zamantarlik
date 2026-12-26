GRANT SELECT, UPDATE ON TABLE
  public.memories,
  public.special_dates,
  public.dreams,
  public.future_letter_index,
  public.future_letters,
  public.profiles,
  public.content_shares,
  public.community_posts,
  public.content_reports,
  public.chat_rooms,
  public.chat_room_members,
  public.chat_messages
TO service_role;

GRANT DELETE ON TABLE public.chat_room_members TO service_role;
