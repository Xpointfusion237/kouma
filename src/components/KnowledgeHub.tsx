import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { BookOpen, HelpCircle, Plus, RefreshCw, Send, ExternalLink } from "lucide-react";
import { supabase } from "../lib/supabase";

type Category = { id: string; name: string; description: string };
type Resource = {
  id: string; author_id: string; category_id: string; content_type: string; title: string;
  summary: string; body: string | null; external_url: string | null; difficulty: string;
  language_code: string; city: string; status: string; moderation_status: string; created_at: string;
};
type Question = {
  id: string; author_id: string; category_id: string; title: string; details: string;
  city: string; status: string; moderation_status: string; created_at: string;
};
type Answer = { id: string; question_id: string; author_id: string; body: string; status: string; created_at: string };

const panel = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 };
const field = { width: "100%", minWidth: 0, minHeight: 42, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const primary = { minHeight: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "9px 13px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" };
const muted = { color: "#687386", fontSize: 12, lineHeight: 1.6 };
const label = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 } as const;
type Tab = "resources" | "questions" | "contribute";

type Props = { userId: string };

export default function KnowledgeHub({ userId }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [tab, setTab] = useState<Tab>("resources");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedQuestion, setSelectedQuestion] = useState("");
  const [answerDraft, setAnswerDraft] = useState("");
  const [resourceCategory, setResourceCategory] = useState("");
  const [resourceType, setResourceType] = useState("guide");
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceSummary, setResourceSummary] = useState("");
  const [resourceBody, setResourceBody] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [difficulty, setDifficulty] = useState("beginner");
  const [questionCategory, setQuestionCategory] = useState("");
  const [questionTitle, setQuestionTitle] = useState("");
  const [questionDetails, setQuestionDetails] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true); setError("");
    const [categoryResult, resourceResult, questionResult, answerResult] = await Promise.all([
      supabase.from("knowledge_categories").select("id,name,description").eq("is_active", true).order("sort_order"),
      supabase.from("knowledge_resources").select("id,author_id,category_id,content_type,title,summary,body,external_url,difficulty,language_code,city,status,moderation_status,created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("knowledge_questions").select("id,author_id,category_id,title,details,city,status,moderation_status,created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("knowledge_answers").select("id,question_id,author_id,body,status,created_at").order("created_at", { ascending: true }).limit(300)
    ]);
    if (categoryResult.error || resourceResult.error || questionResult.error || answerResult.error) {
      setError("Chargement incomplet. Vérifiez les droits Supabase puis actualisez.");
    }
    const cats = categoryResult.data || [];
    setCategories(cats);
    setResources(resourceResult.data || []);
    setQuestions(questionResult.data || []);
    setAnswers(answerResult.data || []);
    if (!resourceCategory && cats[0]) setResourceCategory(cats[0].id);
    if (!questionCategory && cats[0]) setQuestionCategory(cats[0].id);
    setLoading(false);
  }, [resourceCategory, questionCategory]);

  useEffect(() => { void loadData(); }, [loadData]);

  const visibleResources = useMemo(() => resources.filter(item =>
    (item.status === "published" && item.moderation_status === "approved" || item.author_id === userId) &&
    (categoryFilter === "all" || item.category_id === categoryFilter)
  ), [resources, categoryFilter, userId]);
  const visibleQuestions = useMemo(() => questions.filter(item =>
    (item.status === "open" || item.status === "resolved" || item.author_id === userId) &&
    (categoryFilter === "all" || item.category_id === categoryFilter)
  ), [questions, categoryFilter, userId]);
  const categoryName = (id: string) => categories.find(item => item.id === id)?.name || "Catégorie";
  const myResources = resources.filter(item => item.author_id === userId);
  const myQuestions = questions.filter(item => item.author_id === userId);

  async function createResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    if (!resourceCategory) { setError("Aucune catégorie active n'est disponible."); return; }
    if (!resourceBody.trim() && !resourceUrl.trim()) { setError("Ajoutez un contenu ou un lien externe."); return; }
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("knowledge_resources").insert({
      author_id: userId, category_id: resourceCategory, content_type: resourceType,
      title: resourceTitle.trim(), summary: resourceSummary.trim(),
      body: resourceBody.trim() || null, external_url: resourceUrl.trim() || null,
      difficulty, language_code: "fr", city: "Bouaké", status: "draft", moderation_status: "pending"
    });
    if (insertError) setError("Envoi impossible. Vérifiez les champs et réessayez.");
    else {
      setNotice("Votre ressource est enregistrée en attente de validation.");
      setResourceTitle(""); setResourceSummary(""); setResourceBody(""); setResourceUrl("");
      await loadData();
    }
    setSaving(false);
  }

  async function createQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    if (!questionCategory) { setError("Aucune catégorie active n'est disponible."); return; }
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("knowledge_questions").insert({
      author_id: userId, category_id: questionCategory, title: questionTitle.trim(),
      details: questionDetails.trim(), city: "Bouaké", status: "open", moderation_status: "approved"
    });
    if (insertError) setError("Votre question n'a pas pu être publiée. Vérifiez les champs.");
    else {
      setNotice("Votre question est publiée.");
      setQuestionTitle(""); setQuestionDetails("");
      await loadData();
    }
    setSaving(false);
  }

  async function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving || !selectedQuestion) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("knowledge_answers").insert({
      question_id: selectedQuestion, author_id: userId, body: answerDraft.trim(), status: "published"
    });
    if (insertError) setError("Réponse non envoyée. Vous ne pouvez pas répondre à votre propre question ou à une question fermée.");
    else {
      setNotice("Votre réponse a été publiée.");
      setAnswerDraft(""); setSelectedQuestion("");
      await loadData();
    }
    setSaving(false);
  }

  return (
    <section className="community-section" id="savoirs-pratiques">
      <div className="section-head">
        <div><span className="eyebrow">APPRENDRE ET PARTAGER</span><h2>Savoirs pratiques</h2>
          <p>Des guides utiles et des réponses de la communauté, organisés par domaine.</p></div>
        <button type="button" onClick={() => void loadData()} style={primary}><RefreshCw size={16} /> Actualiser</button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
        <button type="button" onClick={() => setTab("resources")} style={{ ...primary, background: tab === "resources" ? "#1a4d8f" : "#eaf0f8", color: tab === "resources" ? "#fff" : "#1a4d8f" }}><BookOpen size={16} /> Guides et tutoriels</button>
        <button type="button" onClick={() => setTab("questions")} style={{ ...primary, background: tab === "questions" ? "#1a4d8f" : "#eaf0f8", color: tab === "questions" ? "#fff" : "#1a4d8f" }}><HelpCircle size={16} /> Questions</button>
        <button type="button" onClick={() => setTab("contribute")} style={{ ...primary, background: tab === "contribute" ? "#1a4d8f" : "#eaf0f8", color: tab === "contribute" ? "#fff" : "#1a4d8f" }}><Plus size={16} /> Contribuer</button>
      </div>
      <div style={{ ...panel, marginBottom: 16 }}>
        <label style={label}>Filtrer par domaine
          <select style={field} value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
            <option value="all">Tous les domaines</option>
            {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </div>
      {error && <p role="alert" style={{ color: "#b42318", background: "#fef3f2", padding: 12, borderRadius: 8 }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#067647", background: "#ecfdf3", padding: 12, borderRadius: 8 }}>{notice}</p>}
      {loading ? <p style={muted}>Chargement des savoirs…</p> : tab === "resources" ? (
        <div style={{ display: "grid", gap: 12 }}>
          {visibleResources.length === 0 && <div style={panel}><p>Aucune ressource publiée dans ce domaine pour le moment.</p><p style={muted}>Les contributions des membres apparaîtront après validation.</p></div>}
          {visibleResources.map(item => <article key={item.id} style={panel}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
              <strong>{item.title}</strong><span style={muted}>{categoryName(item.category_id)} · {item.difficulty === "beginner" ? "Débutant" : item.difficulty === "intermediate" ? "Intermédiaire" : item.difficulty === "advanced" ? "Avancé" : "Tous niveaux"}</span>
            </div>
            <p>{item.summary}</p>
            {item.body && <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.65 }}>{item.body}</p>}
            {item.external_url && <a href={item.external_url} target="_blank" rel="noreferrer" style={{ color: "#1a4d8f", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>Ouvrir la ressource <ExternalLink size={15} /></a>}
            {item.author_id === userId && item.moderation_status === "pending" && <p style={muted}>Votre contribution est en attente de validation.</p>}
          </article>)}
        </div>
      ) : tab === "questions" ? (
        <div style={{ display: "grid", gap: 12 }}>
          {visibleQuestions.length === 0 && <div style={panel}>Aucune question dans ce domaine pour le moment.</div>}
          {visibleQuestions.map(item => <article key={item.id} style={panel}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}><strong>{item.title}</strong><span style={muted}>{categoryName(item.category_id)} · {item.status === "resolved" ? "Résolue" : "Ouverte"}</span></div>
            <p style={{ whiteSpace: "pre-wrap" }}>{item.details}</p>
            <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
              {answers.filter(answer => answer.question_id === item.id && answer.status === "published").map(answer => <div key={answer.id} style={{ borderLeft: "3px solid #ff8c00", padding: "8px 12px", background: "#f8fafc", borderRadius: 6 }}><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{answer.body}</p><small style={muted}>Réponse d'un membre</small></div>)}
            </div>
            {item.author_id !== userId && item.status === "open" && <button type="button" onClick={() => { setSelectedQuestion(item.id); setTab("contribute"); }} style={{ ...primary, marginTop: 12 }}><Send size={15} /> Répondre</button>}
          </article>)}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 16 }}>
          <form onSubmit={createResource} style={{ ...panel, display: "grid", gap: 12 }}>
            <h3 style={{ margin: 0 }}>Partager un guide</h3>
            <p style={muted}>Les ressources passent en brouillon jusqu'à validation par la modération.</p>
            <label style={label}>Domaine<select style={field} value={resourceCategory} onChange={event => setResourceCategory(event.target.value)} required>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label style={label}>Type<select style={field} value={resourceType} onChange={event => setResourceType(event.target.value)}><option value="guide">Guide</option><option value="tutorial">Tutoriel</option><option value="article">Article</option><option value="course">Cours</option><option value="video_link">Lien vidéo</option><option value="document_link">Document externe</option></select></label>
            <label style={label}>Titre<input style={field} value={resourceTitle} onChange={event => setResourceTitle(event.target.value)} minLength={5} maxLength={160} required /></label>
            <label style={label}>Résumé<textarea style={field} value={resourceSummary} onChange={event => setResourceSummary(event.target.value)} minLength={20} maxLength={500} rows={3} required /></label>
            <label style={label}>Contenu<textarea style={field} value={resourceBody} onChange={event => setResourceBody(event.target.value)} maxLength={20000} rows={5} placeholder="Expliquez les étapes, outils ou précautions…" /></label>
            <label style={label}>Lien externe facultatif<input style={field} type="url" value={resourceUrl} onChange={event => setResourceUrl(event.target.value)} placeholder="https://…" /></label>
            <label style={label}>Niveau<select style={field} value={difficulty} onChange={event => setDifficulty(event.target.value)}><option value="beginner">Débutant</option><option value="intermediate">Intermédiaire</option><option value="advanced">Avancé</option><option value="all_levels">Tous niveaux</option></select></label>
            <button type="submit" disabled={saving || !categories.length} style={{ ...primary, opacity: saving || !categories.length ? .6 : 1 }}>{saving ? "Envoi…" : "Soumettre le guide"}</button>
          </form>
          <form onSubmit={createQuestion} style={{ ...panel, display: "grid", gap: 12 }}>
            <h3 style={{ margin: 0 }}>Poser une question</h3>
            <p style={muted}>Décrivez clairement votre problème pour recevoir des réponses utiles.</p>
            <label style={label}>Domaine<select style={field} value={questionCategory} onChange={event => setQuestionCategory(event.target.value)} required>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label style={label}>Question<input style={field} value={questionTitle} onChange={event => setQuestionTitle(event.target.value)} minLength={8} maxLength={180} required /></label>
            <label style={label}>Détails<textarea style={field} value={questionDetails} onChange={event => setQuestionDetails(event.target.value)} minLength={15} maxLength={4000} rows={5} required /></label>
            <button type="submit" disabled={saving || !categories.length} style={{ ...primary, opacity: saving || !categories.length ? .6 : 1 }}>{saving ? "Publication…" : "Publier la question"}</button>
          </form>
          {selectedQuestion && <form onSubmit={submitAnswer} style={{ ...panel, display: "grid", gap: 12, gridColumn: "1 / -1" }}>
            <h3 style={{ margin: 0 }}>Répondre à la question</h3>
            <textarea style={field} value={answerDraft} onChange={event => setAnswerDraft(event.target.value)} minLength={10} maxLength={4000} rows={4} required placeholder="Votre réponse…" />
            <div style={{ display: "flex", gap: 8 }}><button type="submit" disabled={saving} style={primary}>{saving ? "Envoi…" : "Publier la réponse"}</button><button type="button" onClick={() => setSelectedQuestion("")} style={{ ...primary, background: "#eaf0f8", color: "#1a4d8f" }}>Annuler</button></div>
          </form>}
          <div style={{ ...panel, gridColumn: "1 / -1" }}><strong>Vos contributions</strong><p style={muted}>{myResources.length} ressource(s) · {myQuestions.length} question(s)</p>{myResources.filter(item => item.moderation_status === "pending").map(item => <p key={item.id} style={muted}>En attente : {item.title}</p>)}</div>
        </div>
      )}
    </section>
  );
}
