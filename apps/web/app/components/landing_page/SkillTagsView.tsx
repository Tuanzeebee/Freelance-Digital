"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  X, 
  Sparkles, 
  Settings2, 
  Sliders, 
  Check, 
  ChevronRight,
  Bookmark,
  Award
} from 'lucide-react';

interface SkillTagsViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
}

interface SkillCategory {
  id: string;
  labelVN: string;
  labelEN: string;
  skills: string[];
}

type ProficiencyLevel = 1 | 2 | 3;

export default function SkillTagsView({ lang = 'VN', theme = 'light' }: SkillTagsViewProps) {
  // Skill states with full add/delete capabilities
  const [categories, setCategories] = useState<SkillCategory[]>([
    {
      id: "design",
      labelVN: "Thiết kế",
      labelEN: "Design",
      skills: ["UI/UX Design", "Web Design", "Mobile Design", "Figma", "Brand Design"]
    },
    {
      id: "development",
      labelVN: "Phát triển",
      labelEN: "Development",
      skills: ["React", "Next.js", "TypeScript", "JavaScript", "Tailwind CSS"]
    },
    {
      id: "blockchain",
      labelVN: "Blockchain",
      labelEN: "Blockchain",
      skills: ["Solidity", "Smart Contract", "Web3.js", "NFT", "DeFi"]
    },
    {
      id: "tools",
      labelVN: "Công cụ",
      labelEN: "Tools",
      skills: ["Git", "VS Code", "Docker", "PostgreSQL", "MongoDB"]
    },
    {
      id: "other",
      labelVN: "Khác",
      labelEN: "Others",
      skills: ["Project Management", "Agile", "Problem Solving", "Communication"]
    }
  ]);

  const [suggestions, setSuggestions] = useState([
    { name: "Framer", category: "design" },
    { name: "Webflow", category: "design" },
    { name: "Node.js", category: "development" },
    { name: "Python", category: "development" },
    { name: "Testing (Jest)", category: "development" }
  ]);

  const [selectedProficiencySkill, setSelectedProficiencySkill] = useState("React");
  const [proficiencyLevel, setProficiencyLevel] = useState<ProficiencyLevel>(3); // 1: Novice, 2: Intermediate, 3: Advanced

  const [newSkillInput, setNewSkillInput] = useState("");
  const [activeCategoryForAdd, setActiveCategoryForAdd] = useState<string | null>(null);
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);

  const t = {
    VN: {
      title: "Thiết lập skill tags",
      desc: "Quản lý kỹ năng của bạn để AI hiểu bạn hơn và gợi ý dự án phù hợp.",
      yourSkills: "Kỹ năng của bạn",
      suggestedTitle: "Gợi ý skill cho bạn",
      suggestedDesc: "Dựa trên các dự án và xu hướng thị trường.",
      addBtn: "Thêm",
      proficiencyTitle: "Mức độ thông thạo",
      proficiencyDesc: "Đánh giá mức độ của bạn với từng kỹ năng.",
      level1: "Sơ cấp",
      level2: "Trung cấp",
      level3: "Nâng cao",
      saveChanges: "Lưu thay đổi",
      addSkillPlaceholder: "Tên kỹ năng...",
      customSkillBtn: "+ Thêm skill mới",
      savedAlert: "Lưu thay đổi kỹ năng thành công!"
    },
    EN: {
      title: "Configure Skill Tags",
      desc: "Manage your professional skillsets so that AI can deliver matched contract options.",
      yourSkills: "Your Skills",
      suggestedTitle: "Recommended Skills",
      suggestedDesc: "Derived from recent web3 projects and smart contract trends.",
      addBtn: "Add",
      proficiencyTitle: "Proficiency Level",
      proficiencyDesc: "Benchmark your expertise across each configured tag.",
      level1: "Novice",
      level2: "Intermediate",
      level3: "Advanced",
      saveChanges: "Save Changes",
      addSkillPlaceholder: "Skill name...",
      customSkillBtn: "+ Add Custom Skill",
      savedAlert: "Skills configured successfully!"
    }
  }[lang];

  // Handler to delete a skill tag
  const deleteSkill = (catId: string, skillToDelete: string) => {
    setCategories(prev => prev.map(cat => {
      if (cat.id === catId) {
        return {
          ...cat,
          skills: cat.skills.filter(s => s !== skillToDelete)
        };
      }
      return cat;
    }));
  };

  // Handler to add a skill tag
  const addSkill = (catId: string, skillToAdd: string) => {
    if (!skillToAdd.trim()) return;
    setCategories(prev => prev.map(cat => {
      if (cat.id === catId) {
        // Prevent duplicates
        if (cat.skills.includes(skillToAdd)) return cat;
        return {
          ...cat,
          skills: [...cat.skills, skillToAdd]
        };
      }
      return cat;
    }));
    setNewSkillInput("");
    setActiveCategoryForAdd(null);
  };

  // Add from suggestions card
  const handleAddSuggestion = (name: string, categoryId: string) => {
    addSkill(categoryId, name);
    // Remove from suggestion list
    setSuggestions(prev => prev.filter(s => s.name !== name));
  };

  // Master save
  const handleSave = () => {
    setShowSavedFeedback(true);
    setTimeout(() => {
      setShowSavedFeedback(false);
    }, 2500);
  };

  return (
    <div className="space-y-6">
      {/* ---------------- TITLE HEADER ---------------- */}
      <div className="text-left flex items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black font-heading text-slate-900 dark:text-white tracking-tight">
            {t.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">
            {t.desc}
          </p>
        </div>
      </div>

      {/* ---------------- ALERT POPUP ---------------- */}
      <AnimatePresence>
        {showSavedFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="p-4 bg-emerald-500 text-white font-black text-xs rounded-2xl flex items-center gap-2.5 shadow-md justify-center"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>{t.savedAlert}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ---------------- LEFT PANEL: CONFIGURED SKILL GROUPS ---------------- */}
        <div className="lg:col-span-7 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
          <h3 className="text-sm font-black text-slate-900 dark:text-white font-sans flex items-center gap-2 mb-6">
            <Bookmark className="w-4.5 h-4.5 text-brand-cobalt" />
            {t.yourSkills}
          </h3>

          <div className="space-y-5">
            {categories.map((category) => (
              <div 
                key={category.id}
                className="pb-4 border-b border-slate-100 dark:border-slate-800/60 last:border-0 last:pb-0 text-left"
              >
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2.5">
                  {lang === 'VN' ? category.labelVN : category.labelEN}
                </h4>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Skill Tag list */}
                  {category.skills.map((skill) => (
                    <span 
                      key={skill}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#0052FF]/5 dark:bg-blue-950/20 text-[#0052FF] dark:text-blue-400 border border-[#0052FF]/10 hover:border-[#0052FF]/30 transition-all cursor-default"
                    >
                      <span>{skill}</span>
                      <button 
                        onClick={() => deleteSkill(category.id, skill)}
                        className="w-3.5 h-3.5 rounded-full hover:bg-[#0052FF]/10 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-2.5 h-2.5 stroke-[2.5]" />
                      </button>
                    </span>
                  ))}

                  {/* Inline quick add input block */}
                  {activeCategoryForAdd === category.id ? (
                    <div className="inline-flex items-center gap-1 bg-slate-50 dark:bg-[#1C2534] border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-0.5">
                      <input 
                        type="text"
                        autoFocus
                        placeholder={t.addSkillPlaceholder}
                        value={newSkillInput}
                        onChange={(e) => setNewSkillInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') addSkill(category.id, newSkillInput);
                          if (e.key === 'Escape') setActiveCategoryForAdd(null);
                        }}
                        className="bg-transparent border-0 outline-none text-xs text-slate-800 dark:text-white font-bold w-24 py-1"
                      />
                      <button 
                        onClick={() => addSkill(category.id, newSkillInput)}
                        className="p-1 text-emerald-500 hover:text-emerald-600 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </button>
                    </div>
                  ) : (
                    <button 
                      onClick={() => {
                        setNewSkillInput("");
                        setActiveCategoryForAdd(category.id);
                      }}
                      className="w-7 h-7 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-[#0052FF] hover:border-[#0052FF] transition-all cursor-pointer"
                    >
                      <Plus className="w-4.5 h-4.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button 
            onClick={() => {
              // Quick mock trigger to add to other skills
              setNewSkillInput("");
              setActiveCategoryForAdd("other");
            }}
            className="w-full mt-6 py-3 border border-dashed border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-[#0052FF] hover:border-[#0052FF] rounded-2xl text-xs font-black tracking-wide transition-all duration-200 cursor-pointer"
          >
            {t.customSkillBtn}
          </button>
        </div>

        {/* ---------------- RIGHT PANEL: SUGGESTIONS & PROFICIENCY SLIDER ---------------- */}
        <div className="lg:col-span-5 space-y-6">
          {/* Suggestion Card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
            <h3 className="text-sm font-black text-slate-900 dark:text-white font-sans flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 text-amber-500" />
              {t.suggestedTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1.5 mb-5 leading-normal">
              {t.suggestedDesc}
            </p>

            <div className="space-y-2.5">
              {suggestions.length === 0 ? (
                <p className="text-xs font-bold text-slate-400 italic">No suggestions remaining.</p>
              ) : (
                suggestions.map((item) => (
                  <div 
                    key={item.name}
                    className="flex items-center justify-between p-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#161D2E]/40"
                  >
                    <span className="text-xs font-black text-slate-700 dark:text-slate-300 font-sans">{item.name}</span>
                    <button 
                      onClick={() => handleAddSuggestion(item.name, item.category)}
                      className="px-3.5 py-1.5 bg-brand-cobalt text-white rounded-xl text-[10px] font-black tracking-wider transition-all hover:bg-[#0042D0] cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t.addBtn}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Proficiency Card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
            <h3 className="text-sm font-black text-slate-900 dark:text-white font-sans flex items-center gap-2">
              <Sliders className="w-4.5 h-4.5 text-emerald-500" />
              {t.proficiencyTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1.5 mb-5">
              {t.proficiencyDesc}
            </p>

            {/* Selector */}
            <div className="mb-6 text-left">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-2">
                Kỹ năng / Skill
              </label>
              <select 
                value={selectedProficiencySkill}
                onChange={(e) => setSelectedProficiencySkill(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] text-xs font-black text-slate-700 dark:text-slate-200 outline-none"
              >
                {categories.flatMap(c => c.skills).map(skill => (
                  <option key={skill} value={skill}>{skill}</option>
                ))}
              </select>
            </div>

            {/* Slider with labels */}
            <div className="space-y-4">
              <div className="flex items-center justify-between font-mono text-[10px] font-black text-slate-400">
                <span className={proficiencyLevel === 1 ? 'text-brand-cobalt' : ''}>{t.level1}</span>
                <span className={proficiencyLevel === 2 ? 'text-brand-cobalt' : ''}>{t.level2}</span>
                <span className={proficiencyLevel === 3 ? 'text-brand-cobalt' : ''}>{t.level3}</span>
              </div>

              {/* Slider Track and Knobs */}
              <div className="relative pt-2 pb-6">
                <input 
                  type="range"
                  min={1}
                  max={3}
                  value={proficiencyLevel}
                  onChange={(e) => setProficiencyLevel(Number(e.target.value) as ProficiencyLevel)}
                  className="w-full accent-brand-cobalt h-1 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Description box of level */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#161D2E]/50 border border-slate-100 dark:border-slate-800/80 text-left">
                <p className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-sans">
                  <Award className="w-4 h-4 text-[#0052FF]" />
                  {selectedProficiencySkill} - {proficiencyLevel === 1 ? t.level1 : proficiencyLevel === 2 ? t.level2 : t.level3}
                </p>
                <p className="text-[10px] text-slate-400 font-bold mt-1 leading-normal">
                  {proficiencyLevel === 1 
                    ? "Hiểu biết cơ bản, có khả năng thực hiện các tác vụ nhỏ có hướng dẫn." 
                    : proficiencyLevel === 2 
                    ? "Có thể làm việc độc lập, hiểu rõ cấu trúc dự án và giải quyết các bài toán tầm trung." 
                    : "Làm chủ công nghệ, có khả năng tối ưu hóa sâu, thiết kế hệ thống và dẫn dắt kỹ thuật."}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ---------------- BOTTOM ACTIONS BAR ---------------- */}
      <div className="flex justify-end pt-4">
        <button
          onClick={handleSave}
          className="px-8 py-3 bg-brand-cobalt hover:bg-[#0042D0] text-white font-black rounded-2xl text-xs tracking-wider transition-all shadow-md shadow-[#0052FF]/15 cursor-pointer"
        >
          {t.saveChanges}
        </button>
      </div>
    </div>
  );
}
