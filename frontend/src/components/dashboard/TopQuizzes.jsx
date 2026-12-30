import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trophy, Calendar, HelpCircle, ChevronDown, ArrowRight, RotateCcw, Award } from 'lucide-react';

const TopQuizzes = ({ quizzes = [], loading = false }) => {
  const navigate = useNavigate();
  const [expandedId, setExpandedId] = useState(null);

  const toggleExpand = (id) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const getSubjectColor = (subject) => {
    const colors = {
      'Telugu': 'bg-amber-50 text-amber-600 border-amber-100',
      'Hindi': 'bg-rose-50 text-rose-600 border-rose-100',
      'English': 'bg-blue-50 text-blue-600 border-blue-100',
      'Maths': 'bg-purple-50 text-purple-600 border-purple-100',
      'Physics': 'bg-cyan-50 text-cyan-600 border-cyan-100',
      'Chemistry': 'bg-emerald-50 text-emerald-600 border-emerald-100',
      'Biology': 'bg-green-50 text-green-600 border-green-100',
      'Social Studies': 'bg-fuchsia-50 text-fuchsia-600 border-fuchsia-100',
      'Social': 'bg-fuchsia-50 text-fuchsia-600 border-fuchsia-100'
    };
    return colors[subject] || 'bg-slate-50 text-slate-600 border-slate-100';
  };

  const getRankBadge = (rank) => {
    if (rank === 0) return 'bg-yellow-500 text-white shadow-yellow-500/20';
    if (rank === 1) return 'bg-slate-400 text-white shadow-slate-400/20';
    return 'bg-amber-700 text-white shadow-amber-700/20';
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-saas h-[380px] skeleton-pulse flex flex-col justify-between" />
    );
  }

  return (
    <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-saas hover:border-slate-300 transition-smooth flex flex-col min-h-[380px]">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
        <div>
          <h3 className="font-black text-slate-800 text-lg tracking-tight font-sans">Top 3 Quizzes Attempted</h3>
          <p className="text-xs font-semibold text-slate-400 mt-0.5">Your highest performing quiz results</p>
        </div>
        <div className="p-2 rounded-xl bg-purple-50 border border-purple-100 text-purple-500">
          <Trophy className="w-4 h-4" />
        </div>
      </div>

      {/* Body Table Content */}
      <div className="flex-1 flex flex-col justify-center py-2">
        {quizzes.length > 0 ? (
          <div className="w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 tracking-wider uppercase">
                  <th className="py-3 px-2 w-14">Rank</th>
                  <th className="py-3 px-3">Quiz Name</th>
                  <th className="py-3 px-2 text-right">Subject</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {quizzes.map((quiz, index) => {
                  const isExpanded = expandedId === quiz.id;
                  return (
                    <React.Fragment key={quiz.id}>
                      <tr
                        onClick={() => toggleExpand(quiz.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleExpand(quiz.id);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${quiz.quizName}`}
                        className={`cursor-pointer transition-smooth group focus:outline-none focus-visible:bg-indigo-50/60 ${
                          isExpanded ? 'bg-indigo-50/40' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        {/* Rank Badge */}
                        <td className="py-3 px-2">
                          <span className={`flex items-center justify-center w-6 h-6 rounded-lg text-xs font-black shadow-md ${getRankBadge(index)}`}>
                            {index + 1}
                          </span>
                        </td>

                        {/* Quiz Name */}
                        <td className="py-3 px-3">
                          <span className="block font-bold text-slate-800 group-hover:text-indigo-600 transition-smooth text-sm max-w-[200px] sm:max-w-[260px] truncate font-sans">
                            {quiz.quizName}
                          </span>
                        </td>

                        {/* Subject Badge + Expand Chevron */}
                        <td className="py-3 px-2 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${getSubjectColor(quiz.subject)}`}>
                              {quiz.subject}
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0 ${
                                isExpanded ? 'rotate-180 text-indigo-500' : 'group-hover:text-indigo-500'
                              }`}
                            />
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/60">
                          <td colSpan="3" className="px-3 pb-4 pt-2">
                            <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 space-y-3 shadow-sm">
                              <div className="grid grid-cols-3 gap-2.5">
                                <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                                  <span className="flex items-center gap-1 text-[9px] font-black text-slate-400 uppercase tracking-wider">
                                    <Award className="w-3 h-3" />
                                    Score
                                  </span>
                                  <span className="block mt-1 font-extrabold text-sm text-slate-800 font-sans">
                                    {quiz.score}%
                                  </span>
                                </div>

                                <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                                  <span className="flex items-center gap-1 text-[9px] font-black text-slate-400 uppercase tracking-wider">
                                    <RotateCcw className="w-3 h-3" />
                                    Attempts
                                  </span>
                                  <span className="block mt-1 font-extrabold text-sm text-slate-800 font-sans">
                                    {quiz.attempts}
                                  </span>
                                </div>

                                <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                                  <span className="flex items-center gap-1 text-[9px] font-black text-slate-400 uppercase tracking-wider">
                                    <Calendar className="w-3 h-3" />
                                    Date
                                  </span>
                                  <span className="block mt-1 font-bold text-xs text-slate-600 font-sans">
                                    {quiz.date}
                                  </span>
                                </div>
                              </div>

                              {quiz.quizId && (
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigate(`/student/quiz/${quiz.quizId}`, { state: { from: 'dashboard' } });
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition-colors shadow-sm"
                                  >
                                    Open Quiz
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Empty State */
          <div className="flex flex-col items-center justify-center text-center p-6 space-y-3.5 my-auto">
            <div className="w-16 h-16 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400">
              <HelpCircle className="w-8 h-8 stroke-1.5" />
            </div>
            <div>
              <span className="block font-bold text-sm text-slate-700">No Top Quizzes Found</span>
              <p className="text-xs text-slate-400 leading-normal max-w-xs mt-1">
                You have not completed any quizzes yet. Go to the "Tests" section, select a subject, and finish a quiz to list rankings!
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TopQuizzes;
