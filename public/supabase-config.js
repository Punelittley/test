// ========== SIAODQQ — Supabase Configuration & API Layer ==========
const SUPABASE_URL = 'https://sslcgbyhkmmonhbllirk.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNzbGNnYnloa21tb25oYmxsaXJrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI4OTg2NTksImV4cCI6MjA4ODQ3NDY1OX0.Z2r3HCyW8EtE_GHa6u6dDOVM37WMytTnfK_3FB44Jsk';

// ===== Metered TURN Server Config (free 500MB/mo at https://www.metered.ca/stun-turn) =====
// 1. Зарегистрируйся бесплатно на https://www.metered.ca/stun-turn
// 2. Создай приложение, скопируй API Key
// 3. Вставь сюда:
const METERED_API_KEY = 'f6805241512a1810e1917bff2fd8d8a27db2';
const METERED_DOMAIN = 'siaodqq-calls.metered.live';

const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ===== Crypto helpers =====
async function hashPassword(pw) {
    const data = new TextEncoder().encode(pw);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function generateToken() {
    const arr = new Uint8Array(32);
    crypto.getRandomValues(arr);
    return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ===== Helper: get user by token =====
async function getUserByToken(token) {
    if (!token) return null;
    const { data } = await supabase.from('users')
        .select('id, name, username, email, tagline, bio, avatar, banner, is_admin')
        .eq('token', token).single();
    return data;
}

// ========== API OBJECT ==========
const API = {
    // ===== AUTH =====
    async register(name, username, email, password) {
        const password_hash = await hashPassword(password);
        const token = generateToken();
        const { count } = await supabase.from('users').select('*', { count: 'exact', head: true });
        const is_admin = (count || 0) === 0;
        const { data, error } = await supabase.from('users')
            .insert({ name, username, email, password_hash, token, is_admin })
            .select('id, name, username, email, tagline, bio, avatar, banner, is_admin').single();
        if (error) {
            if (error.code === '23505') throw new Error('Email или username уже заняты');
            throw new Error(error.message);
        }
        return { token, user: data };
    },

    async login(email, password) {
        const password_hash = await hashPassword(password);
        const { data: user, error } = await supabase.from('users')
            .select('id, name, username, email, tagline, bio, avatar, banner, is_admin')
            .eq('email', email).eq('password_hash', password_hash).single();
        if (error || !user) throw new Error('Неверный email или пароль');
        const token = generateToken();
        await supabase.from('users').update({ token }).eq('id', user.id);
        return { token, user };
    },

    async getMe(token) {
        const user = await getUserByToken(token);
        if (!user) throw new Error('Invalid token');
        return { user };
    },

    async updateProfile(token, updates) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data, error } = await supabase.from('users').update({
            name: updates.name || me.name,
            username: updates.username || me.username,
            tagline: updates.tagline ?? me.tagline,
            bio: updates.bio ?? me.bio,
            banner: updates.banner ?? me.banner,
            avatar: updates.avatar ?? me.avatar
        }).eq('id', me.id).select('id, name, username, email, tagline, bio, avatar, banner, is_admin').single();
        if (error) {
            if (error.code === '23505') throw new Error('Username уже занят');
            throw new Error(error.message);
        }
        return { user: data };
    },

    async deleteProfile(token) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('users').delete().eq('id', me.id);
        return { ok: true };
    },

    async logout(token) {
        await supabase.from('users').update({ token: null }).eq('token', token);
        return { ok: true };
    },

    // ===== USERS =====
    async getUsers() {
        const { data } = await supabase.from('users')
            .select('id, name, username, tagline, bio, avatar, banner, created_at');
        return { users: data || [] };
    },

    async getUserByUsername(username) {
        const { data, error } = await supabase.from('users')
            .select('id, name, username, email, tagline, bio, avatar, banner, created_at')
            .eq('username', username).single();
        if (error) throw new Error('Пользователь не найден');
        return { user: data };
    },

    // ===== POSTS =====
    async getPosts(userId, token) {
        let query = supabase.from('posts')
            .select('id, author_id, text, created_at')
            .order('created_at', { ascending: false }).limit(50);
        if (userId) query = query.eq('author_id', parseInt(userId));
        const { data: posts } = await query;
        if (!posts || posts.length === 0) return { posts: [] };

        // Get author info
        const authorIds = [...new Set(posts.map(p => p.author_id))];
        const { data: authors } = await supabase.from('users')
            .select('id, name, username, avatar').in('id', authorIds);
        const authorMap = {};
        (authors || []).forEach(a => authorMap[a.id] = a);

        // Get likes counts
        const postIds = posts.map(p => p.id);
        const { data: likes } = await supabase.from('post_likes').select('post_id').in('post_id', postIds);
        const likeCounts = {};
        (likes || []).forEach(l => { likeCounts[l.post_id] = (likeCounts[l.post_id] || 0) + 1; });

        // Get comments counts
        const { data: comments } = await supabase.from('post_comments').select('post_id').in('post_id', postIds);
        const commentCounts = {};
        (comments || []).forEach(c => { commentCounts[c.post_id] = (commentCounts[c.post_id] || 0) + 1; });

        // Check if current user liked
        const me = token ? await getUserByToken(token) : null;
        let myLikes = {};
        if (me) {
            const { data: ml } = await supabase.from('post_likes')
                .select('post_id').eq('user_id', me.id).in('post_id', postIds);
            (ml || []).forEach(l => myLikes[l.post_id] = true);
        }

        // Get comments for each post
        const { data: allComments } = await supabase.from('post_comments')
            .select('id, post_id, user_id, text, created_at')
            .in('post_id', postIds).order('created_at', { ascending: true }).limit(100);
        const commentUserIds = [...new Set((allComments || []).map(c => c.user_id))];
        let commentAuthors = {};
        if (commentUserIds.length > 0) {
            const { data: ca } = await supabase.from('users')
                .select('id, name, username, avatar').in('id', commentUserIds);
            (ca || []).forEach(a => commentAuthors[a.id] = a);
        }

        const enriched = posts.map(p => {
            const author = authorMap[p.author_id] || {};
            const postComments = (allComments || []).filter(c => c.post_id === p.id).map(c => {
                const cu = commentAuthors[c.user_id] || {};
                return { ...c, user_name: cu.name, user_username: cu.username, user_avatar: cu.avatar };
            });
            return {
                ...p,
                author_name: author.name,
                author_username: author.username,
                author_avatar: author.avatar,
                likes_count: likeCounts[p.id] || 0,
                comments_count: commentCounts[p.id] || 0,
                is_liked: !!myLikes[p.id],
                comments: postComments
            };
        });
        return { posts: enriched };
    },

    async createPost(token, text) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data, error } = await supabase.from('posts')
            .insert({ author_id: me.id, text: text.trim() })
            .select('id, author_id, text, created_at').single();
        if (error) throw new Error(error.message);
        return { post: { ...data, author_name: me.name, author_username: me.username, author_avatar: me.avatar, likes_count: 0, comments_count: 0, is_liked: false, comments: [] } };
    },

    async likePost(token, postId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data: existing } = await supabase.from('post_likes')
            .select('id').eq('post_id', postId).eq('user_id', me.id).maybeSingle();
        if (existing) {
            await supabase.from('post_likes').delete().eq('id', existing.id);
        } else {
            await supabase.from('post_likes').insert({ post_id: postId, user_id: me.id });
        }
        const { count } = await supabase.from('post_likes').select('*', { count: 'exact', head: true }).eq('post_id', postId);
        return { liked: !existing, likes_count: count || 0 };
    },

    async commentPost(token, postId, text) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data, error } = await supabase.from('post_comments')
            .insert({ post_id: postId, user_id: me.id, text: text.trim() })
            .select('id, post_id, user_id, text, created_at').single();
        if (error) throw new Error(error.message);
        return { comment: { ...data, user_name: me.name, user_username: me.username, user_avatar: me.avatar } };
    },

    // ===== FRIENDS =====
    async sendFriendRequest(token, targetId) {
        const me = await getUserByToken(token);
        if (!me || targetId === me.id) throw new Error('Невалидный запрос');
        // Check blocked
        const { data: blocked } = await supabase.from('blocked_users')
            .select('id')
            .or(`and(user_id.eq.${me.id},blocked_user_id.eq.${targetId}),and(user_id.eq.${targetId},blocked_user_id.eq.${me.id})`)
            .limit(1);
        if (blocked && blocked.length > 0) throw new Error('Пользователь заблокирован');
        // Check existing
        const { data: existing } = await supabase.from('friend_requests')
            .select('id, from_user_id, to_user_id, status')
            .or(`and(from_user_id.eq.${me.id},to_user_id.eq.${targetId}),and(from_user_id.eq.${targetId},to_user_id.eq.${me.id})`)
            .limit(1);
        if (existing && existing.length > 0) {
            const req = existing[0];
            if (req.status === 'accepted') return { status: 'already_friends' };
            if (req.from_user_id === me.id) return { status: 'already_pending' };
            await supabase.from('friend_requests').update({ status: 'accepted' }).eq('id', req.id);
            return { status: 'accepted' };
        }
        await supabase.from('friend_requests').insert({ from_user_id: me.id, to_user_id: targetId, status: 'pending' });
        return { status: 'pending' };
    },

    async acceptFriendRequest(token, userId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('friend_requests').update({ status: 'accepted' })
            .eq('from_user_id', userId).eq('to_user_id', me.id).eq('status', 'pending');
        return { ok: true };
    },

    async rejectFriendRequest(token, userId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('friend_requests').delete()
            .eq('from_user_id', userId).eq('to_user_id', me.id).eq('status', 'pending');
        return { ok: true };
    },

    async cancelFriendRequest(token, userId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('friend_requests').delete()
            .eq('from_user_id', me.id).eq('to_user_id', userId).eq('status', 'pending');
        return { ok: true };
    },

    async removeFriend(token, userId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('friend_requests').delete()
            .or(`and(from_user_id.eq.${me.id},to_user_id.eq.${userId}),and(from_user_id.eq.${userId},to_user_id.eq.${me.id})`)
            .eq('status', 'accepted');
        return { ok: true };
    },

    async blockUser(token, userId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('friend_requests').delete()
            .or(`and(from_user_id.eq.${me.id},to_user_id.eq.${userId}),and(from_user_id.eq.${userId},to_user_id.eq.${me.id})`);
        await supabase.from('blocked_users').upsert({ user_id: me.id, blocked_user_id: userId }, { onConflict: 'user_id,blocked_user_id' });
        return { ok: true };
    },

    async unblockUser(token, userId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('blocked_users').delete().eq('user_id', me.id).eq('blocked_user_id', userId);
        return { ok: true };
    },

    async getFriends(token) {
        const me = await getUserByToken(token);
        if (!me) return { friends: [] };
        const { data: reqs } = await supabase.from('friend_requests')
            .select('from_user_id, to_user_id')
            .eq('status', 'accepted')
            .or(`from_user_id.eq.${me.id},to_user_id.eq.${me.id}`);
        if (!reqs || reqs.length === 0) return { friends: [] };
        const friendIds = reqs.map(r => r.from_user_id === me.id ? r.to_user_id : r.from_user_id);
        const { data: friends } = await supabase.from('users')
            .select('id, name, username, tagline, avatar').in('id', friendIds);
        return { friends: friends || [] };
    },

    async getIncomingRequests(token) {
        const me = await getUserByToken(token);
        if (!me) return { requests: [] };
        const { data: reqs } = await supabase.from('friend_requests')
            .select('from_user_id').eq('to_user_id', me.id).eq('status', 'pending');
        if (!reqs || reqs.length === 0) return { requests: [] };
        const ids = reqs.map(r => r.from_user_id);
        const { data: users } = await supabase.from('users')
            .select('id, name, username, tagline, avatar').in('id', ids);
        return { requests: users || [] };
    },

    async getOutgoingRequests(token) {
        const me = await getUserByToken(token);
        if (!me) return { requests: [] };
        const { data: reqs } = await supabase.from('friend_requests')
            .select('to_user_id').eq('from_user_id', me.id).eq('status', 'pending');
        if (!reqs || reqs.length === 0) return { requests: [] };
        const ids = reqs.map(r => r.to_user_id);
        const { data: users } = await supabase.from('users')
            .select('id, name, username, tagline, avatar').in('id', ids);
        return { requests: users || [] };
    },

    async getBlocked(token) {
        const me = await getUserByToken(token);
        if (!me) return { blocked: [] };
        const { data: bl } = await supabase.from('blocked_users')
            .select('blocked_user_id').eq('user_id', me.id);
        if (!bl || bl.length === 0) return { blocked: [] };
        const ids = bl.map(b => b.blocked_user_id);
        const { data: users } = await supabase.from('users')
            .select('id, name, username, avatar').in('id', ids);
        return { blocked: users || [] };
    },

    async getFriendStatuses(token) {
        const me = await getUserByToken(token);
        if (!me) return { statuses: {} };
        const statuses = {};
        const { data: accepted } = await supabase.from('friend_requests')
            .select('from_user_id, to_user_id')
            .eq('status', 'accepted')
            .or(`from_user_id.eq.${me.id},to_user_id.eq.${me.id}`);
        (accepted || []).forEach(r => {
            const uid = r.from_user_id === me.id ? r.to_user_id : r.from_user_id;
            statuses[uid] = 'friends';
        });
        const { data: pending } = await supabase.from('friend_requests')
            .select('to_user_id').eq('from_user_id', me.id).eq('status', 'pending');
        (pending || []).forEach(r => { if (!statuses[r.to_user_id]) statuses[r.to_user_id] = 'pending'; });
        return { statuses };
    },

    // ===== CONVERSATIONS =====
    async createConversation(token, name, memberIds, type) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const convType = type || (memberIds && memberIds.length > 1 ? 'group' : 'private');
        // Check existing private chat
        if (convType === 'private' && memberIds && memberIds.length === 1) {
            const targetId = memberIds[0];
            const { data: myConvs } = await supabase.from('conversation_members')
                .select('conversation_id').eq('user_id', me.id);
            if (myConvs && myConvs.length > 0) {
                const convIds = myConvs.map(c => c.conversation_id);
                const { data: targetConvs } = await supabase.from('conversation_members')
                    .select('conversation_id').eq('user_id', targetId).in('conversation_id', convIds);
                if (targetConvs && targetConvs.length > 0) {
                    const sharedConvIds = targetConvs.map(c => c.conversation_id);
                    const { data: privateConvs } = await supabase.from('conversations')
                        .select('id').eq('type', 'private').in('id', sharedConvIds).limit(1);
                    if (privateConvs && privateConvs.length > 0) {
                        return { conversation: { id: privateConvs[0].id, name: '', type: 'private' } };
                    }
                }
            }
        }
        const { data: conv, error } = await supabase.from('conversations')
            .insert({ name: name || '', type: convType })
            .select('id, name, type').single();
        if (error) throw new Error(error.message);
        await supabase.from('conversation_members').insert({ conversation_id: conv.id, user_id: me.id });
        if (memberIds && memberIds.length > 0) {
            const membersToInsert = memberIds.map(id => ({ conversation_id: conv.id, user_id: id }));
            await supabase.from('conversation_members').upsert(membersToInsert, { onConflict: 'conversation_id,user_id' });
        }
        return { conversation: conv };
    },

    async getConversations(token) {
        const me = await getUserByToken(token);
        if (!me) return { conversations: [] };
        const { data: myConvs } = await supabase.from('conversation_members')
            .select('conversation_id').eq('user_id', me.id);
        if (!myConvs || myConvs.length === 0) return { conversations: [] };
        const convIds = myConvs.map(c => c.conversation_id);
        const { data: convs } = await supabase.from('conversations')
            .select('id, name, type, created_at').in('id', convIds);
        if (!convs) return { conversations: [] };
        // Get members
        const { data: allMembers } = await supabase.from('conversation_members')
            .select('conversation_id, user_id').in('conversation_id', convIds);
        const memberUserIds = [...new Set((allMembers || []).map(m => m.user_id))];
        const { data: memberUsers } = await supabase.from('users')
            .select('id, name, username, avatar').in('id', memberUserIds);
        const userMap = {};
        (memberUsers || []).forEach(u => userMap[u.id] = u);
        // Get last messages
        const enriched = [];
        for (const conv of convs) {
            const members = (allMembers || []).filter(m => m.conversation_id === conv.id)
                .map(m => userMap[m.user_id]).filter(Boolean);
            const { data: lastMsgs } = await supabase.from('messages')
                .select('text, created_at').eq('conversation_id', conv.id)
                .order('created_at', { ascending: false }).limit(1);
            enriched.push({
                ...conv,
                members,
                last_message: lastMsgs && lastMsgs[0] ? lastMsgs[0].text : null,
                last_message_at: lastMsgs && lastMsgs[0] ? lastMsgs[0].created_at : null
            });
        }
        enriched.sort((a, b) => new Date(b.last_message_at || b.created_at) - new Date(a.last_message_at || a.created_at));
        return { conversations: enriched };
    },

    async getMessages(token, convId) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data: member } = await supabase.from('conversation_members')
            .select('conversation_id').eq('conversation_id', convId).eq('user_id', me.id).maybeSingle();
        if (!member) throw new Error('Нет доступа');
        const { data: msgs } = await supabase.from('messages')
            .select('id, conversation_id, sender_id, text, type, file_url, file_name, created_at')
            .eq('conversation_id', convId).order('created_at', { ascending: true });
        if (!msgs || msgs.length === 0) return { messages: [] };
        const senderIds = [...new Set(msgs.map(m => m.sender_id))];
        const { data: senders } = await supabase.from('users')
            .select('id, name, username, avatar').in('id', senderIds);
        const senderMap = {};
        (senders || []).forEach(s => senderMap[s.id] = s);
        const enriched = msgs.map(m => {
            const s = senderMap[m.sender_id] || {};
            return { ...m, sender_name: s.name, sender_username: s.username, sender_avatar: s.avatar };
        });
        return { messages: enriched };
    },

    async sendMessage(token, convId, text, type, file_url, file_name) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const msgType = type || 'text';
        const msgText = text ? text.trim() : (file_name || 'Файл');
        const { data, error } = await supabase.from('messages')
            .insert({ conversation_id: parseInt(convId), sender_id: me.id, text: msgText, type: msgType, file_url: file_url || '', file_name: file_name || '' })
            .select('id, conversation_id, sender_id, text, type, file_url, file_name, created_at').single();
        if (error) throw new Error(error.message);
        const message = { ...data, sender_name: me.name, sender_username: me.username, sender_avatar: me.avatar };
        // Broadcast via Supabase Realtime
        try {
            const channel = supabase.channel('chat-' + convId);
            await channel.subscribe();
            await channel.send({ type: 'broadcast', event: 'new_message', payload: message });
            supabase.removeChannel(channel);
        } catch(e) { console.warn('Broadcast error:', e); }
        return { message };
    },

    // ===== TRACKS =====
    async createTrack(token, title, artist, genre, cover_url, duration) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data, error } = await supabase.from('tracks')
            .insert({ title, artist, genre: genre || '', cover_url: cover_url || '', duration: duration || '3:30', uploader_id: me.id, status: 'pending' })
            .select('id, title, artist, genre, status').single();
        if (error) throw new Error(error.message);
        return { track: data };
    },

    async getTracks(status) {
        let query = supabase.from('tracks')
            .select('id, title, artist, genre, cover_url, audio_url, duration, uploader_id, status, created_at')
            .order('created_at', { ascending: false });
        if (status) query = query.eq('status', status);
        else query = query.eq('status', 'approved');
        const { data } = await query;
        return { tracks: data || [] };
    },

    // ===== CHANNELS =====
    async createChannel(token, name, description, avatar, is_public) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data: ch, error } = await supabase.from('channels')
            .insert({ name: name.trim(), description: description || '', avatar: avatar || '', owner_id: me.id, is_public: is_public !== undefined ? is_public : true })
            .select('id, name, description, owner_id').single();
        if (error) throw new Error(error.message);
        await supabase.from('channel_members').insert({ channel_id: ch.id, user_id: me.id, role: 'owner' });
        return { channel: ch };
    },

    async getChannels() {
        const { data: channels } = await supabase.from('channels')
            .select('id, name, description, avatar, owner_id, is_public, created_at')
            .order('created_at', { ascending: false });
        if (!channels || channels.length === 0) return { channels: [] };
        const ownerIds = [...new Set(channels.map(c => c.owner_id))];
        const { data: owners } = await supabase.from('users')
            .select('id, name, username').in('id', ownerIds);
        const ownerMap = {};
        (owners || []).forEach(o => ownerMap[o.id] = o);
        // Get member counts
        const channelIds = channels.map(c => c.id);
        const { data: members } = await supabase.from('channel_members')
            .select('channel_id').in('channel_id', channelIds);
        const memberCounts = {};
        (members || []).forEach(m => { memberCounts[m.channel_id] = (memberCounts[m.channel_id] || 0) + 1; });
        const enriched = channels.map(c => {
            const owner = ownerMap[c.owner_id] || {};
            return { ...c, owner_name: owner.name, owner_username: owner.username, member_count: memberCounts[c.id] || 0 };
        });
        return { channels: enriched };
    },

    async getChannel(id) {
        const { data: ch, error } = await supabase.from('channels')
            .select('id, name, description, avatar, owner_id, is_public, created_at')
            .eq('id', id).single();
        if (error) throw new Error('Канал не найден');
        const { data: owner } = await supabase.from('users')
            .select('name, username').eq('id', ch.owner_id).single();
        const { data: members } = await supabase.from('channel_members')
            .select('user_id, role').eq('channel_id', id);
        const memberIds = (members || []).map(m => m.user_id);
        let memberUsers = [];
        if (memberIds.length > 0) {
            const { data: mu } = await supabase.from('users')
                .select('id, name, username, avatar').in('id', memberIds);
            memberUsers = (mu || []).map(u => {
                const role = (members || []).find(m => m.user_id === u.id)?.role || 'member';
                return { ...u, role };
            });
        }
        return { channel: { ...ch, owner_name: owner?.name, owner_username: owner?.username, member_count: memberUsers.length, members: memberUsers } };
    },

    async joinChannel(token, id) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('channel_members').upsert({ channel_id: parseInt(id), user_id: me.id, role: 'member' }, { onConflict: 'channel_id,user_id' });
        return { ok: true };
    },

    async leaveChannel(token, id) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        await supabase.from('channel_members').delete()
            .eq('channel_id', id).eq('user_id', me.id).neq('role', 'owner');
        return { ok: true };
    },

    async getChannelPosts(channelId) {
        const { data: posts } = await supabase.from('channel_posts')
            .select('id, channel_id, author_id, text, file_url, file_type, file_name, created_at')
            .eq('channel_id', channelId).order('created_at', { ascending: false }).limit(100);
        if (!posts || posts.length === 0) return { posts: [] };
        const authorIds = [...new Set(posts.map(p => p.author_id))];
        const { data: authors } = await supabase.from('users')
            .select('id, name, username, avatar').in('id', authorIds);
        const authorMap = {};
        (authors || []).forEach(a => authorMap[a.id] = a);
        const enriched = posts.map(p => {
            const a = authorMap[p.author_id] || {};
            return { ...p, author_name: a.name, author_username: a.username, author_avatar: a.avatar };
        });
        return { posts: enriched };
    },

    async createChannelPost(token, channelId, text, file_url, file_type, file_name) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data: ch } = await supabase.from('channels').select('owner_id').eq('id', channelId).single();
        if (!ch || ch.owner_id !== me.id) throw new Error('Только владелец канала может публиковать');
        const { data, error } = await supabase.from('channel_posts')
            .insert({ channel_id: parseInt(channelId), author_id: me.id, text: text || '', file_url: file_url || '', file_type: file_type || 'text', file_name: file_name || '' })
            .select('id, channel_id, author_id, text, created_at').single();
        if (error) throw new Error(error.message);
        return { post: data };
    },

    async deleteChannel(token, id) {
        const me = await getUserByToken(token);
        if (!me) throw new Error('Not authenticated');
        const { data: ch } = await supabase.from('channels').select('owner_id').eq('id', id).single();
        if (!ch || (ch.owner_id !== me.id && !me.is_admin)) throw new Error('Нет прав');
        await supabase.from('channels').delete().eq('id', id);
        return { ok: true };
    },

    async getMyChannels(token) {
        const me = await getUserByToken(token);
        if (!me) return { channels: [] };
        const { data: memberships } = await supabase.from('channel_members')
            .select('channel_id').eq('user_id', me.id);
        if (!memberships || memberships.length === 0) return { channels: [] };
        const channelIds = memberships.map(m => m.channel_id);
        const { data: channels } = await supabase.from('channels')
            .select('id, name, description, avatar, owner_id, created_at')
            .in('id', channelIds);
        // Get member counts
        const { data: members } = await supabase.from('channel_members')
            .select('channel_id').in('channel_id', channelIds);
        const memberCounts = {};
        (members || []).forEach(m => { memberCounts[m.channel_id] = (memberCounts[m.channel_id] || 0) + 1; });
        const enriched = (channels || []).map(c => ({ ...c, member_count: memberCounts[c.id] || 0 }));
        return { channels: enriched };
    },

    // ===== ADMIN =====
    async getAdminStats(token) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        const [u, p, c, m, tp, ta, tr, f, ch] = await Promise.all([
            supabase.from('users').select('*', { count: 'exact', head: true }),
            supabase.from('posts').select('*', { count: 'exact', head: true }),
            supabase.from('conversations').select('*', { count: 'exact', head: true }),
            supabase.from('messages').select('*', { count: 'exact', head: true }),
            supabase.from('tracks').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
            supabase.from('tracks').select('*', { count: 'exact', head: true }).eq('status', 'approved'),
            supabase.from('tracks').select('*', { count: 'exact', head: true }).eq('status', 'rejected'),
            supabase.from('friend_requests').select('*', { count: 'exact', head: true }).eq('status', 'accepted'),
            supabase.from('channels').select('*', { count: 'exact', head: true })
        ]);
        return { users: u.count, posts: p.count, conversations: c.count, messages: m.count, tracks_pending: tp.count, tracks_approved: ta.count, tracks_rejected: tr.count, friends: f.count, channels: ch.count };
    },

    async getAdminUsers(token) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        const { data } = await supabase.from('users')
            .select('id, name, username, email, tagline, bio, avatar, banner, is_admin, created_at')
            .order('id', { ascending: true });
        return { users: data || [] };
    },

    async getAdminPosts(token) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        const { data: posts } = await supabase.from('posts')
            .select('id, author_id, text, created_at')
            .order('created_at', { ascending: false });
        if (!posts) return { posts: [] };
        const authorIds = [...new Set(posts.map(p => p.author_id))];
        const { data: authors } = await supabase.from('users').select('id, name, username').in('id', authorIds);
        const authorMap = {};
        (authors || []).forEach(a => authorMap[a.id] = a);
        return { posts: posts.map(p => ({ ...p, author_name: (authorMap[p.author_id] || {}).name, author_username: (authorMap[p.author_id] || {}).username })) };
    },

    async getAdminTracks(token) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        const { data: tracks } = await supabase.from('tracks')
            .select('id, title, artist, genre, cover_url, audio_url, duration, uploader_id, status, created_at')
            .order('created_at', { ascending: false });
        if (!tracks) return { tracks: [] };
        const uploaderIds = [...new Set(tracks.map(t => t.uploader_id))];
        const { data: uploaders } = await supabase.from('users').select('id, name').in('id', uploaderIds);
        const uploaderMap = {};
        (uploaders || []).forEach(u => uploaderMap[u.id] = u);
        return { tracks: tracks.map(t => ({ ...t, uploader_name: (uploaderMap[t.uploader_id] || {}).name })) };
    },

    async moderateTrack(token, id, status) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        await supabase.from('tracks').update({ status }).eq('id', id);
        return { ok: true };
    },

    async deleteTrack(token, id) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        await supabase.from('tracks').delete().eq('id', id);
        return { ok: true };
    },

    async deleteUser(token, id) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        if (id === me.id) throw new Error('Нельзя удалить себя');
        await supabase.from('users').delete().eq('id', id);
        return { ok: true };
    },

    async deletePost(token, id) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        await supabase.from('posts').delete().eq('id', id);
        return { ok: true };
    },

    async makeAdmin(token, id) {
        const me = await getUserByToken(token);
        if (!me || !me.is_admin) throw new Error('Нет прав');
        await supabase.from('users').update({ is_admin: true }).eq('id', id);
        return { ok: true };
    }
};
