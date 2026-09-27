"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  X, 
  Sparkles, 
  Sliders, 
  Check, 
  Bookmark, 
  Award,
  Search,
  ChevronDown,
  Layers,
  CheckCircle2,
  Save
} from 'lucide-react';

interface SkillTagsViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  onSkillsUpdate?: (allSkills: string[]) => void;
  isEmbedded?: boolean;
  onClose?: () => void;
}

interface SkillCategory {
  id: string;
  labelVN: string;
  labelEN: string;
  skills: string[];
}

/** Master standard catalog of verified professional Web3 / Tech / Design skills */
const MASTER_SKILL_CATALOG: Record<string, { labelVN: string; labelEN: string; skills: string[] }> = {
  design: {
    labelVN: "Thiết kế",
    labelEN: "Design",
    skills: [
      "UI/UX Design", "Web Design", "Mobile Design", "Figma", "Brand Design",
      "Framer", "Design Systems", "Prototyping", "User Research", "Adobe Illustrator",
      "Adobe Photoshop", "Motion Graphics", "3D Modeling", "Wireframing", "Iconography",
      "Tailwind UI", "Micro-interactions", "Responsive Design"
    ]
  },
  development: {
    labelVN: "Phát triển",
    labelEN: "Development",
    skills: [
      "React", "Next.js", "TypeScript", "JavaScript", "Tailwind CSS",
      "Node.js", "Vue.js", "Python", "Go", "Rust",
      "GraphQL", "REST API", "HTML5 & CSS3", "Redux & Zustand", "PostgreSQL",
      "MongoDB", "Express.js", "NestJS", "Prisma ORM", "Docker",
      "CI/CD Pipeline", "Unit Testing (Jest)", "Redis"
    ]
  },
  blockchain: {
    labelVN: "Blockchain & Web3",
    labelEN: "Blockchain & Web3",
    skills: [
      "Solidity", "Smart Contract", "Web3.js", "Ethers.js", "NFT Development",
      "DeFi Protocols", "Avalanche Subnets", "Hardhat & Foundry", "Rust (Solana)",
      "ERC-20 & ERC-721", "IPFS & Arweave", "Chainlink Oracles", "Smart Contract Audit",
      "Tokenomics", "Layer 2 & Rollups", "Cross-Chain Bridges", "The Graph Indexer", "dApp Architecture"
    ]
  },
  tools: {
    labelVN: "Công cụ & Hạ tầng",
    labelEN: "Tools & Infrastructure",
    skills: [
      "Git & GitHub", "VS Code", "Docker", "Postman", "Supabase",
      "Firebase", "Vercel", "AWS Cloud", "Linux / Bash", "Jira & Linear",
      "Figma Dev Mode", "GitHub Actions", "Vite"
    ]
  },
  other: {
    labelVN: "Kỹ năng bổ trợ",
    labelEN: "Soft Skills & Management",
    skills: [
      "Project Management", "Agile & Scrum", "Problem Solving", "Technical Writing",
      "Code Review", "Communication", "Team Leadership", "DAO Governance",
      "Public Speaking", "Community Management"
    ]
  }
};

export default function SkillTagsView({ 
  lang = 'VN', 
  onSkillsUpdate,
  isEmbedded = false
}: SkillTagsViewProps) {
  const isVN = lang === 'VN';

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
      labelVN: "Blockchain & Web3",
      labelEN: "Blockchain & Web3",
      skills: ["Solidity", "Smart Contract", "Web3.js", "NFT Development", "DeFi Protocols"]
    },
    {
      id: "tools",
      labelVN: "Công cụ & Hạ tầng",
      labelEN: "Tools & Infrastructure",
      skills: ["Git & GitHub", "VS Code", "Docker", "PostgreSQL", "MongoDB"]
    },
    {
      id: "other",
      labelVN: "Kỹ năng bổ trợ",
      labelEN: "Soft Skills & Management",
      skills: ["Project Management", "Agile & Scrum", "Problem Solving", "Communication"]
    }
  ]);

  // Flattened array of all currently selected skills across categories
  const allSelectedSkills = useMemo(() => {
    return categories.flatMap(c => c.skills);
  }, [categories]);

  // Suggested skills that are not already selected
  const [suggestedPool, setSuggestedPool] = useState([
    { name: "Framer", category: "design" },
    { name: "Node.js", category: "development" },
    { name: "Avalanche Subnets", category: "blockchain" },
    { name: "Hardhat & Foundry", category: "blockchain" },
    { name: "Prisma ORM", category: "development" }
  ]);

  const activeSuggestions = useMemo(() => {
    return suggestedPool.filter(item => !allSelectedSkills.includes(item.name));
  }, [suggestedPool, allSelectedSkills]);

  // Combobox dropdown state for inline category selector
  const [activeCategoryDropdown, setActiveCategoryDropdown] = useState<string | null>(null);
  const [inlineSearchQuery, setInlineSearchQuery] = useState("");

  // Global Combobox Modal state
  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [catalogActiveTab, setCatalogActiveTab] = useState<string>('all');
  const [catalogSearchQuery, setCatalogSearchQuery] = useState("");

  // Proficiency slider state
  const [selectedProficiencySkill, setSelectedProficiencySkill] = useState("React");
  const [proficiencyLevel, setProficiencyLevel] = useState<1 | 2 | 3>(3);

  const [showSavedFeedback, setShowSavedFeedback] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [initialCategories, setInitialCategories] = useState(() => JSON.stringify(categories));

  const hasSkillChanges = useMemo(() => {
    return JSON.stringify(categories) !== initialCategories;
  }, [categories, initialCategories]);

  // Handle Cancel - reset back to initial categories and stay on page
  const handleCancel = () => {
    try {
      const parsed = JSON.parse(initialCategories);
      setCategories(parsed);
    } catch {
      // noop
    }
  };

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setActiveCategoryDropdown(null);
        setInlineSearchQuery("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const t = {
    VN: {
      title: "Thiết lập skill tags",
      desc: "Chọn các kỹ năng từ danh mục chuẩn hóa để AI phân tích và đề xuất các dự án phù hợp nhất.",
      yourSkills: "Kỹ năng của bạn",
      suggestedTitle: "Gợi ý kỹ năng cho bạn",
      suggestedDesc: "Dựa trên các dự án và xu hướng Smart Contract / Web3 mới nhất.",
      addBtn: "Thêm",
      proficiencyTitle: "Mức độ thông thạo",
      proficiencyDesc: "Đánh giá mức độ thành thạo của bạn với từng kỹ năng.",
      level1: "Sơ cấp",
      level2: "Trung cấp",
      level3: "Nâng cao",
      saveChanges: "Lưu thay đổi",
      cancel: "Hủy",
      comboboxPlaceholder: "Tìm kiếm kỹ năng...",
      openComboboxBtn: "+ Chọn thêm từ kho kỹ năng chuẩn",
      savedAlert: "Đã lưu thay đổi skill tags thành công!",
      noSkillsFound: "Không tìm thấy kỹ năng nào phù hợp",
      allSkillsAdded: "Đã thêm tất cả kỹ năng trong mục này",
      catalogModalTitle: "Kho danh mục Kỹ năng (Skill Combobox)",
      catalogModalDesc: "Chọn kỹ năng có sẵn từ danh mục tiêu chuẩn. Không cần tự gõ phím.",
      closeModal: "Đóng",
      addedBadge: "Đã có",
      clickToAdd: "Bấm để thêm"
    },
    EN: {
      title: "Configure Skill Tags",
      desc: "Select verified skills from the standardized catalog for precision AI contract matching.",
      yourSkills: "Your Configured Skills",
      suggestedTitle: "Recommended Skills",
      suggestedDesc: "Derived from trending smart contract audits and web3 dApps.",
      addBtn: "Add",
      proficiencyTitle: "Proficiency Level",
      proficiencyDesc: "Benchmark your expertise across each configured tag.",
      level1: "Novice",
      level2: "Intermediate",
      level3: "Advanced",
      saveChanges: "Save Changes",
      cancel: "Cancel",
      comboboxPlaceholder: "Search verified skills...",
      openComboboxBtn: "+ Select from Standard Skill Catalog",
      savedAlert: "Skill tags updated successfully!",
      noSkillsFound: "No matching skills found",
      allSkillsAdded: "All skills in this group are already added",
      catalogModalTitle: "Standardized Skill Catalog (Combobox)",
      catalogModalDesc: "Select from curated industry skillsets without manual typing.",
      closeModal: "Done",
      addedBadge: "Added",
      clickToAdd: "Click to add"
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

  // Handler to add a skill from the standard catalog
  const addSkillFromCatalog = (catId: string, skillToAdd: string) => {
    if (!skillToAdd) return;
    setCategories(prev => prev.map(cat => {
      if (cat.id === catId) {
        if (cat.skills.includes(skillToAdd)) return cat;
        return {
          ...cat,
          skills: [...cat.skills, skillToAdd]
        };
      }
      return cat;
    }));
    // Reset dropdown search
    setInlineSearchQuery("");
  };

  // Add suggestion
  const handleAddSuggestion = (name: string, categoryId: string) => {
    addSkillFromCatalog(categoryId, name);
    setSuggestedPool(prev => prev.filter(s => s.name !== name));
  };

  // Master save
  const handleSave = () => {
    setShowSavedFeedback(true);
    setInitialCategories(JSON.stringify(categories));
    const allCurrentSkills = categories.flatMap(c => c.skills);
    if (onSkillsUpdate) {
      onSkillsUpdate(allCurrentSkills);
    }
    setTimeout(() => {
      setShowSavedFeedback(false);
    }, 1500);
  };

  // Get available (unselected) skills for a specific category
  const getAvailableCategorySkills = (catId: string, query: string) => {
    const catalogItem = MASTER_SKILL_CATALOG[catId];
    if (!catalogItem) return [];

    return catalogItem.skills.filter(skill => {
      const notSelected = !allSelectedSkills.includes(skill);
      const matchesSearch = skill.toLowerCase().includes(query.toLowerCase());
      return notSelected && matchesSearch;
    });
  };

  // Flattened unselected skills for the global catalog modal
  const globalFilteredCatalog = useMemo(() => {
    const list: { catId: string; catLabel: string; skill: string; isAlreadyAdded: boolean }[] = [];

    Object.entries(MASTER_SKILL_CATALOG).forEach(([catKey, catData]) => {
      if (catalogActiveTab !== 'all' && catalogActiveTab !== catKey) {
        return;
      }

      catData.skills.forEach(skill => {
        const isAlreadyAdded = allSelectedSkills.includes(skill);
        const matchesQuery = skill.toLowerCase().includes(catalogSearchQuery.toLowerCase()) ||
          catData.labelVN.toLowerCase().includes(catalogSearchQuery.toLowerCase()) ||
          catData.labelEN.toLowerCase().includes(catalogSearchQuery.toLowerCase());

        if (matchesQuery) {
          list.push({
            catId: catKey,
            catLabel: isVN ? catData.labelVN : catData.labelEN,
            skill,
            isAlreadyAdded
          });
        }
      });
    });

    return list;
  }, [catalogActiveTab, catalogSearchQuery, allSelectedSkills, isVN]);

  return (
    <div className={`space-y-6 w-full ${isEmbedded ? 'text-left' : ''}`}>
      
      {/* ---------------- TITLE HEADER WITH SAVE BUTTON ---------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border-primary/60 text-left">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-text-primary font-heading tracking-tight">
            {t.title}
          </h2>
          <p className="text-xs text-text-muted mt-0.5">
            {t.desc}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCancel}
            disabled={!hasSkillChanges}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
              hasSkillChanges
                ? 'bg-bg-secondary text-text-primary hover:bg-border-primary/30 border-border-primary cursor-pointer'
                : 'bg-bg-secondary/40 text-text-muted/60 border-border-primary/40 cursor-not-allowed opacity-50'
            }`}
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!hasSkillChanges}
            className={`px-6 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
              hasSkillChanges
                ? 'bg-brand-cobalt text-white hover:bg-brand-cobalt/90 cursor-pointer shadow-md shadow-brand-cobalt/20 active:scale-95'
                : 'bg-bg-secondary/70 text-text-muted border border-border-primary/60 cursor-not-allowed opacity-50'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>{t.saveChanges}</span>
          </button>
        </div>
      </div>

      {/* ---------------- ALERT POPUP ---------------- */}
      <AnimatePresence>
        {showSavedFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="p-4 bg-emerald-500 text-white font-extrabold text-xs rounded-2xl flex items-center gap-2.5 shadow-md justify-center"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>{t.savedAlert}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= GLOBAL SKILL CATALOG COMBOBOX MODAL ================= */}
      {isCatalogModalOpen && (
        <div className="fixed inset-0 bg-[#0A2540]/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-bg-card border border-border-primary rounded-3xl p-6 max-w-2xl w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left max-h-[85vh] flex flex-col">
            
            {/* Modal Header */}
            <div className="flex justify-between items-start pb-3 border-b border-border-primary">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-text-primary font-heading">
                    {t.catalogModalTitle}
                  </h3>
                  <p className="text-xs text-text-muted mt-0.5">
                    {t.catalogModalDesc}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsCatalogModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-bg-secondary hover:bg-border-primary/40 flex items-center justify-center text-text-muted hover:text-text-primary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Filter Bar (Combobox Filter) */}
            <div className="relative">
              <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input 
                type="text"
                autoFocus
                value={catalogSearchQuery}
                onChange={(e) => setCatalogSearchQuery(e.target.value)}
                placeholder={t.comboboxPlaceholder}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary outline-none focus:border-brand-cobalt/50"
              />
              {catalogSearchQuery && (
                <button
                  onClick={() => setCatalogSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap gap-1.5 pb-1">
              <button
                onClick={() => setCatalogActiveTab('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  catalogActiveTab === 'all' 
                    ? 'bg-brand-cobalt text-white shadow-xs' 
                    : 'bg-bg-secondary text-text-muted hover:text-text-primary'
                }`}
              >
                {isVN ? "Tất cả danh mục" : "All Categories"}
              </button>
              {Object.entries(MASTER_SKILL_CATALOG).map(([key, item]) => (
                <button
                  key={key}
                  onClick={() => setCatalogActiveTab(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    catalogActiveTab === key 
                      ? 'bg-brand-cobalt text-white shadow-xs' 
                      : 'bg-bg-secondary text-text-muted hover:text-text-primary'
                  }`}
                >
                  {isVN ? item.labelVN : item.labelEN}
                </button>
              ))}
            </div>

            {/* Skills Catalog Grid with Selection */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[220px]">
              {globalFilteredCatalog.length === 0 ? (
                <div className="py-12 text-center text-text-muted text-xs font-bold">
                  {t.noSkillsFound}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {globalFilteredCatalog.map((item) => {
                    return (
                      <div
                        key={`${item.catId}-${item.skill}`}
                        className={`p-3 rounded-2xl border transition-all flex items-center justify-between text-left ${
                          item.isAlreadyAdded
                            ? 'bg-emerald-500/5 border-emerald-500/20 opacity-70'
                            : 'bg-bg-secondary/60 hover:bg-brand-cobalt/5 border-border-primary hover:border-brand-cobalt/40'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-extrabold text-text-primary truncate">
                            {item.skill}
                          </p>
                          <span className="text-[10px] font-bold text-text-muted">
                            {item.catLabel}
                          </span>
                        </div>

                        {item.isAlreadyAdded ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                            <span>{t.addedBadge}</span>
                          </span>
                        ) : (
                          <button
                            onClick={() => addSkillFromCatalog(item.catId, item.skill)}
                            className="px-3 py-1.5 rounded-xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white text-xs font-extrabold shrink-0 transition-all flex items-center gap-1 cursor-pointer shadow-xs active:scale-95"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{t.addBtn}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Bottom Done Button */}
            <div className="pt-3 border-t border-border-primary flex justify-between items-center">
              <span className="text-xs font-bold text-text-muted">
                {allSelectedSkills.length} {isVN ? "kỹ năng đã kích hoạt" : "skills configured"}
              </span>

              <button
                onClick={() => setIsCatalogModalOpen(false)}
                className="px-6 py-2 rounded-xl bg-brand-cobalt text-white text-xs font-bold hover:bg-brand-cobalt/90 cursor-pointer shadow-sm"
              >
                {t.closeModal}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ================= MAIN 2-COLUMN VIEW ================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ---------------- LEFT PANEL: CONFIGURED SKILL GROUPS ---------------- */}
        <div className="lg:col-span-7 bg-bg-card border border-border-primary rounded-3xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
          
          <div className="flex items-center justify-between mb-6 pb-2 border-b border-border-primary/60">
            <h3 className="text-sm font-extrabold text-text-primary font-sans flex items-center gap-2">
              <Bookmark className="w-4.5 h-4.5 text-brand-cobalt" />
              {t.yourSkills}
            </h3>

            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-xl bg-bg-secondary text-text-muted border border-border-primary/40">
              {allSelectedSkills.length} Tags
            </span>
          </div>

          <div className="space-y-6">
            {categories.map((category) => {
              const availableSkillsForThisCategory = getAvailableCategorySkills(category.id, inlineSearchQuery);
              const isDropdownOpen = activeCategoryDropdown === category.id;

              return (
                <div 
                  key={category.id}
                  className="pb-5 border-b border-border-primary/60 last:border-0 last:pb-0 text-left relative"
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-text-muted">
                      {isVN ? category.labelVN : category.labelEN}
                    </h4>

                    <span className="text-[10px] font-bold text-text-muted">
                      {category.skills.length} / {MASTER_SKILL_CATALOG[category.id]?.skills.length || 0}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Selected Skill Tags */}
                    {category.skills.map((skill) => (
                      <span 
                        key={skill}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-cobalt/5 text-brand-cobalt border border-brand-cobalt/15 hover:border-brand-cobalt/35 transition-all cursor-default select-none"
                      >
                        <span>{skill}</span>
                        <button 
                          onClick={() => deleteSkill(category.id, skill)}
                          className="w-4 h-4 rounded-full hover:bg-brand-cobalt/15 flex items-center justify-center cursor-pointer transition-colors"
                          title="Xóa tag"
                        >
                          <X className="w-2.5 h-2.5 stroke-[2.5]" />
                        </button>
                      </span>
                    ))}

                    {/* ================= INLINE COMBOBOX TRIGGER ================= */}
                    <div className="relative inline-block" ref={isDropdownOpen ? dropdownRef : undefined}>
                      <button 
                        onClick={() => {
                          setInlineSearchQuery("");
                          setActiveCategoryDropdown(isDropdownOpen ? null : category.id);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          isDropdownOpen 
                            ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-xs' 
                            : 'border-dashed border-border-primary hover:border-brand-cobalt text-text-muted hover:text-brand-cobalt hover:bg-brand-cobalt/5'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isVN ? "Chọn skill..." : "Select skill..."}</span>
                        <ChevronDown className={`w-3 h-3 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                      </button>

                      {/* Dropdown Combobox Menu */}
                      {isDropdownOpen && (
                        <div className="absolute left-0 top-full mt-2 w-72 bg-bg-card border border-border-primary rounded-2xl shadow-xl z-40 p-3 space-y-2 animate-in fade-in-50 zoom-in-95 duration-150">
                          
                          {/* Search within dropdown */}
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              autoFocus
                              value={inlineSearchQuery}
                              onChange={(e) => setInlineSearchQuery(e.target.value)}
                              placeholder={t.comboboxPlaceholder}
                              className="w-full pl-8 pr-3 py-1.5 bg-bg-secondary rounded-xl text-xs font-bold text-text-primary border border-border-primary outline-none focus:border-brand-cobalt"
                            />
                          </div>

                          {/* Filtered skill list to pick from */}
                          <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                            {availableSkillsForThisCategory.length === 0 ? (
                              <div className="py-4 text-center text-text-muted text-[11px] font-bold">
                                {inlineSearchQuery ? t.noSkillsFound : t.allSkillsAdded}
                              </div>
                            ) : (
                              availableSkillsForThisCategory.map((unselectedSkill) => (
                                <button
                                  key={unselectedSkill}
                                  onClick={() => {
                                    addSkillFromCatalog(category.id, unselectedSkill);
                                  }}
                                  className="w-full px-3 py-2 text-left text-xs font-bold text-text-primary hover:text-brand-cobalt hover:bg-brand-cobalt/5 rounded-xl transition-colors flex items-center justify-between group cursor-pointer"
                                >
                                  <span>{unselectedSkill}</span>
                                  <Plus className="w-3.5 h-3.5 text-text-muted group-hover:text-brand-cobalt" />
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Large Combobox Catalog Modal Trigger */}
          <button 
            onClick={() => {
              setCatalogSearchQuery("");
              setCatalogActiveTab('all');
              setIsCatalogModalOpen(true);
            }}
            className="w-full mt-6 py-3.5 border-2 border-dashed border-border-primary hover:border-brand-cobalt/60 text-brand-cobalt bg-brand-cobalt/[0.02] hover:bg-brand-cobalt/5 rounded-2xl text-xs font-extrabold tracking-wide transition-all duration-200 cursor-pointer flex items-center justify-center gap-2"
          >
            <Layers className="w-4 h-4" />
            <span>{t.openComboboxBtn}</span>
          </button>
        </div>

        {/* ---------------- RIGHT PANEL: SUGGESTIONS & PROFICIENCY SLIDER ---------------- */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Suggestion Card with Unselected Skills */}
          <div className="bg-bg-card border border-border-primary rounded-3xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
            <h3 className="text-sm font-extrabold text-text-primary font-sans flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 text-amber-500" />
              {t.suggestedTitle}
            </h3>
            <p className="text-xs text-text-muted font-bold mt-1.5 mb-5 leading-normal">
              {t.suggestedDesc}
            </p>

            <div className="space-y-2.5">
              {activeSuggestions.length === 0 ? (
                <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 text-center text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isVN ? "Bạn đã chọn tất cả các gợi ý nổi bật!" : "All suggestions have been added!"}</span>
                </div>
              ) : (
                activeSuggestions.map((item) => (
                  <div 
                    key={item.name}
                    className="flex items-center justify-between p-3 rounded-2xl border border-border-primary/60 bg-bg-secondary/50"
                  >
                    <div>
                      <span className="text-xs font-extrabold text-text-primary font-sans block">{item.name}</span>
                      <span className="text-[10px] text-text-muted font-bold">
                        {isVN ? MASTER_SKILL_CATALOG[item.category]?.labelVN : MASTER_SKILL_CATALOG[item.category]?.labelEN}
                      </span>
                    </div>

                    <button 
                      onClick={() => handleAddSuggestion(item.name, item.category)}
                      className="px-3 py-1.5 bg-brand-cobalt text-white rounded-xl text-xs font-bold transition-all hover:bg-brand-cobalt/90 cursor-pointer flex items-center gap-1 shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addBtn}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Proficiency Card */}
          <div className="bg-bg-card border border-border-primary rounded-3xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
            <h3 className="text-sm font-extrabold text-text-primary font-sans flex items-center gap-2">
              <Sliders className="w-4.5 h-4.5 text-emerald-500" />
              {t.proficiencyTitle}
            </h3>
            <p className="text-xs text-text-muted font-bold mt-1.5 mb-5">
              {t.proficiencyDesc}
            </p>

            {/* Selector */}
            <div className="mb-6 text-left">
              <label className="text-[10px] font-extrabold uppercase tracking-wider text-text-muted block mb-2">
                {isVN ? "Chọn kỹ năng cần thẩm định" : "Benchmark Skill"}
              </label>
              <select 
                value={selectedProficiencySkill}
                onChange={(e) => setSelectedProficiencySkill(e.target.value)}
                className="w-full p-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-extrabold text-text-primary outline-none focus:border-brand-cobalt"
              >
                {allSelectedSkills.map(skill => (
                  <option key={skill} value={skill}>{skill}</option>
                ))}
              </select>
            </div>

            {/* Slider with labels */}
            <div className="space-y-4">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold text-text-muted">
                <span className={proficiencyLevel === 1 ? 'text-brand-cobalt font-bold' : ''}>{t.level1}</span>
                <span className={proficiencyLevel === 2 ? 'text-brand-cobalt font-bold' : ''}>{t.level2}</span>
                <span className={proficiencyLevel === 3 ? 'text-brand-cobalt font-bold' : ''}>{t.level3}</span>
              </div>

              {/* Slider Track and Knobs */}
              <div className="relative pt-2 pb-6">
                <input 
                  type="range"
                  min={1}
                  max={3}
                  value={proficiencyLevel}
                  onChange={(e) => setProficiencyLevel(Number(e.target.value) as 1 | 2 | 3)}
                  className="w-full accent-brand-cobalt h-1.5 bg-bg-secondary rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Description box of level */}
              <div className="p-3.5 rounded-2xl bg-bg-secondary/60 border border-border-primary text-left">
                <p className="text-xs font-extrabold text-text-primary flex items-center gap-1.5 font-sans">
                  <Award className="w-4 h-4 text-brand-cobalt" />
                  {selectedProficiencySkill} - {proficiencyLevel === 1 ? t.level1 : proficiencyLevel === 2 ? t.level2 : t.level3}
                </p>
                <p className="text-[11px] text-text-muted font-medium mt-1 leading-relaxed">
                  {proficiencyLevel === 1 
                    ? (isVN ? "Hiểu biết cơ bản, có khả năng thực hiện các tác vụ nhỏ có hướng dẫn." : "Fundamental understanding, able to execute minor guided tasks.")
                    : proficiencyLevel === 2 
                    ? (isVN ? "Có thể làm việc độc lập, hiểu rõ cấu trúc dự án và giải quyết các bài toán tầm trung." : "Autonomous delivery, solid project architecture knowledge.")
                    : (isVN ? "Làm chủ công nghệ, có khả năng tối ưu hóa sâu, thiết kế hệ thống và dẫn dắt kỹ thuật." : "Mastery level, deep contract optimization & system design expertise.")}
                </p>
              </div>
            </div>
          </div>

        </div>
      </div>

    </div>
  );
}
