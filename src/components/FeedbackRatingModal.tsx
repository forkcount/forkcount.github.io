import React, { useState, useEffect, useRef } from 'react';
import { Star, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext.js';
import { supabase } from '../services/supabase.js';

const RATING_DONE_KEY = 'forkcount_rating_done';
const RATING_DISMISSED_KEY = 'forkcount_rating_dismissed';

function isRatingPopupResolved(): boolean {
  try {
    return (
      localStorage.getItem(RATING_DONE_KEY) === 'true' ||
      localStorage.getItem(RATING_DISMISSED_KEY) === 'true'
    );
  } catch {
    return false;
  }
}

export const FeedbackRatingModal: React.FC = () => {
  const {
    allDiaryItems,
    userId,
    isLoading,
    isAddFoodOpen,
    isAuthModalOpen,
    showErrorToast
  } = useApp();

  const [isOpen, setIsOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const resolvedThisSessionRef = useRef(false);

  useEffect(() => {
    if (isLoading || resolvedThisSessionRef.current || isRatingPopupResolved()) {
      return;
    }
    if (!isAddFoodOpen && !isAuthModalOpen && allDiaryItems.length >= 3) {
      setIsOpen(true);
    }
  }, [allDiaryItems.length, isLoading, isAddFoodOpen, isAuthModalOpen]);

  if (!isOpen || isRatingPopupResolved() || resolvedThisSessionRef.current) {
    return null;
  }

  const handleMaybeLater = () => {
    resolvedThisSessionRef.current = true;
    try {
      localStorage.setItem(RATING_DISMISSED_KEY, 'true');
    } catch (err) {
      console.error('Failed to persist rating dismissal flag:', err);
    }
    setIsOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (rating < 1 || rating > 5) {
      setFormError('Please select a star rating from 1 to 5.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr) {
        console.error('Feedback submit getSession error:', sessionErr);
      }

      const authUid = sessionData?.session?.user?.id;
      const isUuid = (val?: string | null) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
      const resolvedUserId = authUid || (isUuid(userId) ? userId : null);

      const payload: Record<string, any> = {
        stars: rating,
        message: comment.trim() || null
      };
      if (resolvedUserId) {
        payload.user_id = resolvedUserId;
      }

      const { error } = await supabase.from('feedback').insert(payload);
      if (error) {
        console.error('Feedback insert error:', error);
        throw error;
      }

      resolvedThisSessionRef.current = true;
      try {
        localStorage.setItem(RATING_DONE_KEY, 'true');
      } catch (storageErr) {
        console.error('Failed to persist rating completion flag:', storageErr);
      }
      setIsOpen(false);
    } catch (err: any) {
      console.error('Feedback submit failed:', err);
      const msg = err?.message || 'Could not submit feedback. Please try again.';
      setFormError(msg);
      showErrorToast(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayRating = hoveredRating || rating;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="forkcount-rating-modal-title"
      className="fixed inset-0 z-[96] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 no-print"
    >
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
        <div className="space-y-1 text-center">
          <h2
            id="forkcount-rating-modal-title"
            className="text-base font-bold text-zinc-100"
          >
            How&apos;s ForkCount so far?
          </h2>
          <p className="text-xs text-zinc-400">
            Tap a star to let us know how tracking is going.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 5 Star Buttons */}
          <div className="flex items-center justify-center gap-2" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((starValue) => {
              const isActive = starValue <= displayRating;
              return (
                <button
                  key={starValue}
                  type="button"
                  role="radio"
                  aria-checked={rating === starValue}
                  aria-label={`${starValue} ${starValue === 1 ? 'star' : 'stars'}`}
                  onMouseEnter={() => setHoveredRating(starValue)}
                  onMouseLeave={() => setHoveredRating(0)}
                  onClick={() => {
                    setRating(starValue);
                    if (formError) setFormError(null);
                  }}
                  className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-amber-400/50 transition-colors"
                >
                  <Star
                    className={`w-6 h-6 transition-colors ${
                      isActive ? 'fill-amber-400 text-amber-400' : 'text-zinc-600'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Feedback Text Box */}
          <div>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Anything broken? Anything you want added?"
              aria-label="Anything broken? Anything you want added?"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-teal-500 resize-none"
            />
          </div>

          {formError && (
            <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-500/40 rounded-xl px-3 py-2">
              {formError}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleMaybeLater}
              className="flex-1 py-2.5 px-3 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-300 font-semibold rounded-xl text-xs transition-colors"
            >
              Maybe later
            </button>
            <button
              type="submit"
              disabled={isSubmitting || rating === 0}
              className="flex-1 py-2.5 px-3 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <span>Submit</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
