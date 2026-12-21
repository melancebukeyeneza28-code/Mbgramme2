/**
 * PostsContext — PostgreSQL-backed via API server.
 * Local AsyncStorage cache for instant rendering; synced with real DB.
 * Comments remain local (no DB table yet) to keep the interface stable.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, API_BASE } from "@/lib/api";

export interface Comment {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  text: string;
  createdAt: string;
  replies?: Comment[];
}

export interface Post {
  id: string;
  userId: string;
  userName: string;
  userUsername: string;
  userAvatar?: string;
  text: string;
  imageUri?: string;
  mediaType?: "image" | "video";
  hashtags?: string[];
  likes: string[];
  comments: Comment[];
  shadowbanned?: boolean;
  createdAt: string;
}

interface PostsContextType {
  posts: Post[];
  allPosts: Post[];
  isLoading: boolean;
  addPost: (post: Omit<Post, "id" | "likes" | "comments" | "createdAt">) => Promise<void>;
  likePost: (postId: string, userId: string) => Promise<void>;
  addComment: (postId: string, comment: Omit<Comment, "id" | "createdAt">) => Promise<void>;
  replyToComment: (postId: string, commentId: string, reply: Omit<Comment, "id" | "createdAt">) => Promise<void>;
  getPostsByUser: (userId: string) => Post[];
  refreshPosts: () => Promise<void>;
  deletePost: (postId: string, userId: string) => Promise<void>;
  shadowbanPost: (postId: string, adminToken?: string) => Promise<void>;
}

const PostsContext = createContext<PostsContextType | null>(null);

const CACHE_KEY = "mbgramme_posts_v4";
const COMMENTS_KEY = "mbgramme_comments_v1";

export function PostsProvider({ children }: { children: React.ReactNode }) {
  const [allPosts, setAllPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const commentsRef = useRef<Record<string, Comment[]>>({});

  const posts = allPosts.filter((p) => !p.shadowbanned);

  /* ── Load comments from storage ────────────────────────────────────── */
  useEffect(() => {
    AsyncStorage.getItem(COMMENTS_KEY).then((raw) => {
      if (raw) try { commentsRef.current = JSON.parse(raw); } catch {}
    }).catch(() => {});
  }, []);

  const saveComments = useCallback(() => {
    AsyncStorage.setItem(COMMENTS_KEY, JSON.stringify(commentsRef.current)).catch(() => {});
  }, []);

  /* ── Merge server posts with local comments ─────────────────────────── */
  const mergePosts = useCallback((serverPosts: Post[]) => {
    return serverPosts.map((p) => ({
      ...p,
      comments: commentsRef.current[p.id] ?? p.comments,
    }));
  }, []);

  /* ── Fetch from API ─────────────────────────────────────────────────── */
  const fetchFromServer = useCallback(async (): Promise<Post[]> => {
    const data = await api<{ posts: Post[] }>("/posts");
    return data.posts ?? [];
  }, []);

  /* ── Load on mount ──────────────────────────────────────────────────── */
  useEffect(() => {
    (async () => {
      // Show cache immediately
      const cached = await AsyncStorage.getItem(CACHE_KEY).catch(() => null);
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as Post[];
          const cleaned = Array.isArray(parsed) ? parsed.filter((post) => post.id !== "sample1") : [];
          setAllPosts(mergePosts(cleaned));
          if (cleaned.length !== parsed.length) {
            AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cleaned)).catch(() => {});
          }
        } catch {}
      }
      // Fetch fresh from server
      try {
        const fresh = await fetchFromServer();
        const merged = mergePosts(fresh);
        setAllPosts(merged);
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify(fresh)).catch(() => {});
      } catch {
        if (!cached) setAllPosts([]);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [fetchFromServer, mergePosts]);

  /* ── refreshPosts ────────────────────────────────────────────────────── */
  const refreshPosts = useCallback(async () => {
    try {
      const fresh = await fetchFromServer();
      const merged = mergePosts(fresh);
      setAllPosts(merged);
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(fresh)).catch(() => {});
    } catch {}
  }, [fetchFromServer, mergePosts]);

  /* ── addPost ──────────────────────────────────────────────────────────── */
  const addPost = useCallback(async (
    postData: Omit<Post, "id" | "likes" | "comments" | "createdAt">
  ) => {
    try {
      const data = await api<{ post: Post }>("/posts", {
        method: "POST",
        body: JSON.stringify({ userId: postData.userId, text: postData.text, imageUri: postData.imageUri }),
      });
      const newPost: Post = { ...data.post, comments: [] };
      setAllPosts((prev) => [newPost, ...prev]);
    } catch (error) {
      throw error;
    }
  }, []);

  /* ── likePost ─────────────────────────────────────────────────────────── */
  const likePost = useCallback(async (postId: string, userId: string) => {
    // Optimistic update
    setAllPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const likes = p.likes.includes(userId)
          ? p.likes.filter((id) => id !== userId)
          : [...p.likes, userId];
        return { ...p, likes };
      })
    );
    // Sync to server
    try {
      const data = await api<{ likedBy: string[] }>(`/posts/${postId}/like`, {
        method: "POST",
        body: JSON.stringify({ userId }),
      });
      setAllPosts((prev) =>
        prev.map((p) => p.id === postId ? { ...p, likes: data.likedBy } : p)
      );
    } catch {}
  }, []);

  /* ── addComment ───────────────────────────────────────────────────────── */
  const addComment = useCallback(async (
    postId: string,
    comment: Omit<Comment, "id" | "createdAt">
  ) => {
    const newComment: Comment = {
      ...comment,
      id: Date.now().toString(36),
      createdAt: new Date().toISOString(),
      replies: [],
    };
    commentsRef.current[postId] = [...(commentsRef.current[postId] ?? []), newComment];
    saveComments();
    setAllPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, comments: commentsRef.current[postId]! } : p
      )
    );
  }, [saveComments]);

  /* ── replyToComment ───────────────────────────────────────────────────── */
  const replyToComment = useCallback(async (
    postId: string,
    commentId: string,
    reply: Omit<Comment, "id" | "createdAt">
  ) => {
    const newReply: Comment = {
      ...reply,
      id: Date.now().toString(36),
      createdAt: new Date().toISOString(),
    };
    commentsRef.current[postId] = (commentsRef.current[postId] ?? []).map((c) =>
      c.id === commentId
        ? { ...c, replies: [...(c.replies ?? []), newReply] }
        : c
    );
    saveComments();
    setAllPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, comments: commentsRef.current[postId]! } : p
      )
    );
  }, [saveComments]);

  /* ── getPostsByUser ───────────────────────────────────────────────────── */
  const getPostsByUser = useCallback(
    (userId: string) => allPosts.filter((p) => p.userId === userId),
    [allPosts]
  );

  /* ── deletePost ───────────────────────────────────────────────────────── */
  const deletePost = useCallback(async (postId: string, userId: string) => {
    await api(`/posts/${postId}`, {
      method: "DELETE",
      body: JSON.stringify({ userId }),
    });
    const remaining = allPosts.filter((post) => post.id !== postId);
    setAllPosts(remaining);
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(remaining)).catch(() => {});
  }, [allPosts]);

  /* ── shadowbanPost ────────────────────────────────────────────────────── */
  const shadowbanPost = useCallback(async (postId: string, adminToken?: string) => {
    await api(`/admin/posts/${postId}`, {
      method: "DELETE",
      headers: adminToken ? { "x-admin-token": adminToken } : {},
    });
    const remaining = allPosts.filter((post) => post.id !== postId);
    setAllPosts(remaining);
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(remaining)).catch(() => {});
  }, [allPosts]);

  return (
    <PostsContext.Provider
      value={{
        posts,
        allPosts,
        isLoading,
        addPost,
        likePost,
        addComment,
        replyToComment,
        getPostsByUser,
        refreshPosts,
        deletePost,
        shadowbanPost,
      }}
    >
      {children}
    </PostsContext.Provider>
  );
}

export function usePosts(): PostsContextType {
  const ctx = useContext(PostsContext);
  if (!ctx) throw new Error("usePosts must be used within PostsProvider");
  return ctx;
}
