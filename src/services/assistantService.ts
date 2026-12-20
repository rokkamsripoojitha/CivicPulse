import { TRANSLATIONS } from '@/i18n';
import type { AssistantMessage } from '@/types/ai';
import type { Complaint, Department, Profile, SupportedLanguage } from '@/types/database';
import { computePredictiveHotspots } from './aiEngine';

interface AssistantContext {
  user: Profile;
  complaints: Complaint[];
  departments: Department[];
  language: SupportedLanguage;
}

export function getSuggestedPrompts(role: Profile['role'], language: SupportedLanguage = 'en'): string[] {
  if (language === 'hi') {
    if (role === 'citizen') {
      return [
        'मेरी शिकायतों की स्थिति देखें',
        'समाधान प्रक्रिया कैसे काम करती है?',
        'आस-पास कौन सी गंभीर समस्याएँ हैं?',
        'स्पष्ट फोटो रिपोर्ट करने के सुझाव',
      ];
    }
    if (role === 'worker') {
      return [
        'मेरे सक्रिय कार्य दिखाएँ',
        'अच्छी मरम्मत फोटो कैसे लें?',
        'सबसे उच्च प्राथमिकता वाला कार्य कौन सा है?',
      ];
    }
    return [
      'लंबित गंभीर शिकायतों का सारांश',
      'किन हॉटस्पॉट्स पर ध्यान देना है?',
      'विभाग कार्यभार की तुलना करें',
      'प्राथमिकता स्कोर कैसे तय होता है?',
    ];
  }
  if (language === 'te') {
    if (role === 'citizen') {
      return [
        'నా ఫిర్యాదుల స్థితి చూడండి',
        'పరిష్కార ప్రక్రియ ఎలా పనిచేస్తుంది?',
        'సమీపంలోని ముఖ్యమైన సమస్యలు ఏవి?',
        'మంచి ఫోటో తీసేందుకు సూచనలు',
      ];
    }
    if (role === 'worker') {
      return [
        'నాకు కేటాయించిన పనులు చూపు',
        'మంచి మరమ్మత్తు ఫోటో ఎలా తీయాలి?',
        'అత్యధిక ప్రాధాన్యత పని ఏది?',
      ];
    }
    return [
      'పెండింగ్ తీవ్రమైన ఫిర్యాదుల సారాంశం',
      'ఏ హాట్‌స్పాట్‌లకు ముందుగా మరమ్మత్తు కావాలి?',
      'విభాగాల పనిభారాన్ని పోల్చండి',
      'ప్రాధాన్యత స్కోర్ ఎలా గణిస్తారు?',
    ];
  }
  if (role === 'citizen') {
    return [
      'Check status of my complaints',
      'How does the resolution process work?',
      'Which issues are nearby or urgent?',
      'Tips for reporting a clear issue photo',
    ];
  }
  if (role === 'worker') {
    return [
      'Show my active assigned tasks',
      'What makes a good after-repair photo?',
      'Which task has the highest priority?',
    ];
  }
  return [
    'Summarize pending critical complaints',
    'Which hotspots need preventive maintenance?',
    'Compare department workloads',
    'Explain how priority scores work',
  ];
}

/**
 * Role-scoped AI Assistant (respects data visibility strictly — never leaks
 * private citizen info or authority-only data to unauthorized roles).
 */
export function generateAssistantReply(prompt: string, ctx: AssistantContext): AssistantMessage {
  const { user, complaints, departments, language } = ctx;
  const dict = TRANSLATIONS[language];
  const catShort = (c: Complaint['category']) => dict[`category.${c}.short`];
  const stLabel = (s: Complaint['status']) => dict[`status.${s}`];
  const q = prompt.toLowerCase();

  let content = '';
  const disclaimer =
    language === 'hi'
      ? 'स्थानीय संदर्भ-आधारित सहायक। महत्वपूर्ण निर्णय डैशबोर्ड में सत्यापित करें।'
      : language === 'te'
        ? 'స్థానిక సందర్భ-ఆధారిత సహాయకుడు. ముఖ్యమైన నిర్ణయాలను డాష్‌బోర్డ్‌లో ధృవీకరించండి.'
        : 'Local Context-Aware Assistant. Verify critical decisions in the dashboard.';

  if (user.role === 'citizen') {
    const mine = complaints.filter((c) => c.citizen_id === user.id && c.status !== 'withdrawn');
    const active = mine.filter((c) => c.status !== 'resolved' && c.status !== 'rejected');

    if (
      q.includes('status') || q.includes('my complaint') || q.includes('track') ||
      q.includes('स्थिति') || q.includes('స్థితి')
    ) {
      if (mine.length === 0) {
        content =
          language === 'hi'
            ? 'आपने अभी कोई शिकायत दर्ज नहीं की है। फोटो अपलोड करने के लिए **समस्या दर्ज करें** पर क्लिक करें।'
            : language === 'te'
              ? 'మీరు ఇంకా ఎలాంటి ఫిర్యాదులు సమర్పించలేదు. **సమస్యను నివేదించండి** క్లిక్ చేసి ఫోటో అప్‌లోడ్ చేయండి.'
              : 'You have not submitted any complaints yet. Click **Report an Issue** to upload a photo and get instant AI analysis.';
      } else {
        const lines = mine
          .slice(0, 4)
          .map(
            (c) =>
              `• **${c.complaint_number}** (${catShort(c.category)}, ${c.locality}): ${stLabel(c.status)} — ${c.priority_score}/100`
          )
          .join('\n');
        content =
          language === 'hi'
            ? `आपकी **${mine.length}** शिकायतें हैं (**${active.length}** सक्रिय):\n\n${lines}`
            : language === 'te'
              ? `మీకు **${mine.length}** ఫిర్యాదులు ఉన్నాయి (**${active.length}** క్రియాశీలంగా):\n\n${lines}`
              : `You have **${mine.length}** active/historical complaint(s) (**${active.length}** currently open):\n\n${lines}`;
      }
    } else if (
      q.includes('how') || q.includes('process') || q.includes('work') ||
      q.includes('कैसे') || q.includes('ప్రక్రియ')
    ) {
      content =
        language === 'hi'
          ? 'CivicPulse की 8-चरणीय पारदर्शी प्रक्रिया:\n1. **जमा की गई** → फोटो, विवरण और स्थान पिन करें।\n2. **AI विश्लेषित** → श्रेणी, गंभीरता और डुप्लिकेट जाँच।\n3. **समीक्षाधीन** → नगर टीम समीक्षा करती है।\n4. **सौंपी गई** → विभाग व कर्मचारी नियुक्त।\n5. **प्रगति पर** → मरम्मत कार्य शुरू।\n6. **समाधान जमा** → मरम्मत के बाद का फोटो।\n7. **सत्यापित** → AI + अधिकारी तुलना जाँच।\n8. **समाधान हुआ** → आप रेटिंग दें या पुनः खोलें।'
          : language === 'te'
            ? 'CivicPulse యొక్క 8-దశల పారదర్శక ప్రక్రియ:\n1. **సమర్పించబడింది** → ఫోటో, వివరణ, స్థలం పిన్ చేయండి.\n2. **AI విశ్లేషించింది** → వర్గం, తీవ్రత & నకిలీ తనిఖీ.\n3. **సమీక్షలో ఉంది** → మున్సిపల్ బృందం పరిశీలిస్తుంది.\n4. **కేటాయించబడింది** → విభాగం & సిబ్బంది కేటాయింపు.\n5. **పని జరుగుతోంది** → మరమ్మత్తు ప్రారంభం.\n6. **పరిష్కారం సమర్పించబడింది** → మరమ్మత్తు తర్వాత ఫోటో.\n7. **ధృవీకరించబడింది** → AI + అధికారి పోలిక తనిఖీ.\n8. **పరిష్కరించబడింది** → రేటింగ్ ఇవ్వండి లేదా మళ్లీ తెరవండి.'
            : 'CivicPulse uses an 8-stage transparent workflow:\n\n1. **Submitted** → You upload a photo, description & pin.\n2. **AI Analyzed** → Suggests category, severity & checks duplicates.\n3. **Under Review** → Municipal team verifies scope.\n4. **Assigned** → Routed to department & field worker.\n5. **In Progress** → Crew begins on-site repair.\n6. **Resolution Submitted** → Worker uploads after-repair photo.\n7. **Verified** → AI + human reviewer compare before/after.\n8. **Resolved** → You rate the repair or reopen if incomplete.';
    } else if (
      q.includes('nearby') || q.includes('urgent') || q.includes('around') ||
      q.includes('आस-पास') || q.includes('సమీప')
    ) {
      const publicTop = complaints
        .filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected' && c.status !== 'resolved')
        .sort((a, b) => b.priority_score - a.priority_score)
        .slice(0, 4);
      content =
        `Top unresolved public issues around ${user.locality || 'Hyderabad'}:\n\n` +
        publicTop
          .map(
            (c) =>
              `• **${c.title}** — ${c.locality} (${dict[`severity.${c.priority_level}`]}, ${c.confirmation_count} ${dict['common.confirms']})`
          )
          .join('\n') +
        (language === 'hi'
          ? '\n\nडुप्लिकेट से बचने के लिए **आस-पास की समस्याएँ** खोलकर समर्थन करें।'
          : language === 'te'
            ? '\n\nనకిలీ ఫిర్యాదులను నివారించేందుకు **సమీప సమస్యలు** తెరిచి మద్దతు ఇవ్వండి.'
            : '\n\nOpen **Nearby Issues** to confirm any issue you also witness instead of creating a duplicate.');
    } else if (
      q.includes('photo') || q.includes('tip') || q.includes('report') ||
      q.includes('फोटो') || q.includes('ఫోటో')
    ) {
      content =
        language === 'hi'
          ? 'तेज़ सत्यापन के लिए सुझाव:\n• दिन के उजाले में आस-पास की कोई पहचान (खंभा, बोर्ड, किनारा) दिखने के साथ फोटो लें।\n• GPS उपयोग करें या मानचित्र पिन सही जगह रखें।\n• आप **English, हिन्दी या తెలుగు** में लिख सकते हैं!'
          : language === 'te'
            ? 'వేగవంతమైన ధృవీకరణకు సూచనలు:\n• పగటి వెలుతురులో సమీప గుర్తు (పోల్, బోర్డ్, కర్బ్) కనిపించేలా ఫోటో తీయండి.\n• GPS వాడండి లేదా మ్యాప్ పిన్‌ను సరిగ్గా ఉంచండి.\n• మీరు **English, हिन्दी లేదా తెలుగు**లో నివేదించవచ్చు!'
            : 'Tips for faster verification:\n• Capture in daylight with a landmark (curb, pole, or shop sign) visible.\n• Stand safely 2–3 meters back so scale is clear.\n• Pin the exact spot using GPS or drag the map marker.\n• You can write in **English, Hindi, or Telugu**!';
    } else {
      content =
        language === 'hi'
          ? `नमस्ते ${user.full_name.split(' ')[0]}! मैं आपकी **${mine.length}** शिकायतों को ट्रैक करने, प्रक्रिया समझाने या आस-पास की समस्याएँ दिखाने में मदद कर सकता हूँ।`
          : language === 'te'
            ? `నమస్కారం ${user.full_name.split(' ')[0]}! మీ **${mine.length}** ఫిర్యాదులను ట్రాక్ చేయడానికి, ప్రక్రియను వివరించడానికి లేదా సమీప సమస్యలను చూపించడానికి నేను సహాయపడగలను.`
            : `Hi ${user.full_name.split(' ')[0]}! I can help you track your **${mine.length}** complaints, explain the resolution workflow, or highlight nearby community issues needing confirmation.`;
    }
  } else if (user.role === 'worker') {
    const mine = complaints.filter(
      (c) => c.status !== 'resolved' && c.status !== 'withdrawn' && c.status !== 'rejected' && c.assigned_worker_id
    );
    if (
      q.includes('photo') || q.includes('proof') || q.includes('after') ||
      q.includes('फोटो') || q.includes('ఫోటో')
    ) {
      content =
        language === 'hi'
          ? 'सुचारू AI + अधिकारी अनुमोदन के लिए:\n• **मरम्मत के बाद की फोटो उसी कोण से लें** जहाँ से मूल फोटो ली गई थी।\n• अच्छी रोशनी रखें और धुंधली फोटो से बचें।\n• किए गए कार्य और सामग्री का संक्षिप्त विवरण लिखें।'
          : language === 'te'
            ? 'సులభమైన AI + అధికారి ఆమోదం కోసం:\n• **మరమ్మత్తు తర్వాత ఫోటోను అదే కోణం నుండి** తీయండి.\n• మంచి వెలుతురు ఉండేలా చూసుకోండి.\n• వాడిన సామాగ్రి మరియు చేసిన పనిని సంక్షిప్తంగా రాయండి.'
            : 'For smooth AI + authority resolution approval:\n• Take the **after-repair photo from the same angle** as the original defect.\n• Ensure good lighting and no camera blur.\n• Add a short note describing material/work completed (e.g., hot-mix patch, valve replacement, drain desilting).';
    } else if (
      q.includes('priority') || q.includes('highest') ||
      q.includes('प्राथमिकता') || q.includes('ప్రాధాన్యత')
    ) {
      const top = [...mine].sort((a, b) => b.priority_score - a.priority_score)[0];
      content = top
        ? language === 'hi'
          ? `सर्वोच्च प्राथमिकता कार्य: **${top.complaint_number}** — ${top.title} (${top.locality}), स्कोर **${top.priority_score}/100** (${dict[`severity.${top.priority_level}`]})।`
          : language === 'te'
            ? `అత్యధిక ప్రాధాన్యత పని: **${top.complaint_number}** — ${top.title} (${top.locality}), స్కోర్ **${top.priority_score}/100** (${dict[`severity.${top.priority_level}`]}).`
            : `Highest-priority field task: **${top.complaint_number}** — ${top.title} (${top.locality}), scored **${top.priority_score}/100** (${top.priority_level.toUpperCase()}). ${top.priority_reason}`
        : language === 'hi'
          ? 'सभी सौंपे गए कार्य पूर्ण हो चुके हैं!'
          : language === 'te'
            ? 'కేటాయించిన అన్ని పనులు పూర్తయ్యాయి!'
            : 'All assigned tasks are currently cleared!';
    } else {
      content =
        language === 'hi'
          ? 'आप अपने सक्रिय कार्य **सौंपे गए कार्य** पृष्ठ में देख सकते हैं। कार्यस्थल पर पहुँचकर *प्रगति पर* अपडेट करें और मरम्मत के बाद फोटो जमा करें।'
          : language === 'te'
            ? 'మీరు మీ పనులను **కేటాయించిన పనులు** పేజీలో చూడవచ్చు. సైట్ వద్ద *పని జరుగుతోంది* అని మార్చి, తర్వాత ఫోటోను సమర్పించండి.'
            : `You can view your assigned field tasks directly in **Assigned Tasks**. Update status to *In Progress* once on-site, and submit an after-repair photo when completed.`;
    }
  } else {
    // Authority (Admin / Dept Manager)
    const scoped =
      user.role === 'department_manager' && user.department_id
        ? complaints.filter((c) => c.department_id === user.department_id || !c.department_id)
        : complaints;

    const open = scoped.filter((c) => !['resolved', 'withdrawn', 'rejected'].includes(c.status));
    const critical = open.filter((c) => c.priority_level === 'critical' || c.severity === 'critical');

    if (
      q.includes('critical') || q.includes('pending') || q.includes('urgent') ||
      q.includes('गंभीर') || q.includes('लंबित') || q.includes('తీవ్ర') || q.includes('పెండింగ్')
    ) {
      const top = [...critical]
        .sort((a, b) => b.priority_score - a.priority_score)
        .slice(0, 4);
      content = top.length
        ? (language === 'hi'
            ? `कुल **${open.length}** खुली शिकायतों में से **${critical.length}** अति गंभीर हैं:\n\n`
            : language === 'te'
              ? `మొత్తం **${open.length}** తెరిచి ఉన్న ఫిర్యాదులలో **${critical.length}** అత్యంత తీవ్రమైనవి:\n\n`
              : `There are **${critical.length}** open critical complaints (out of ${open.length} open total):\n\n`) +
          top
            .map(
              (c) =>
                `• **${c.complaint_number}** (${c.locality}) — ${c.title} · **${c.priority_score}/100** · ${c.confirmation_count} ${dict['common.confirms']}`
            )
            .join('\n')
        : language === 'hi'
          ? `अच्छी खबर — अभी आपके क्षेत्र में कोई अति गंभीर शिकायत लंबित नहीं है (${open.length} अन्य खुली)।`
          : language === 'te'
            ? `శుభవార్త — మీ పరిధిలో ప్రస్తుతం తీవ్రమైన ఫిర్యాదులు ఏవీ లేవు (${open.length} ఇతర తెరిచి ఉన్నవి).`
            : `Good news — zero unresolved critical complaints in your scope right now (${open.length} other open items).`;
    } else if (
      q.includes('hotspot') || q.includes('prevent') || q.includes('cluster') || q.includes('trend') ||
      q.includes('हॉटस्पॉट') || q.includes('హాట్‌స్పాట్')
    ) {
      const hotspots = computePredictiveHotspots(scoped).slice(0, 3);
      content =
        (language === 'hi'
          ? 'प्रमुख आवर्ती समस्या क्लस्टर (ऐतिहासिक डेमो डेटा पर आधारित):\n\n'
          : language === 'te'
            ? 'ప్రధాన పునరావృత సమస్యల క్లస్టర్‌లు (డెమో డేటా ఆధారంగా):\n\n'
            : 'Top recurring issue clusters (based on historical demo records):\n\n') +
        hotspots
          .map(
            (h) =>
              `• **${h.locality} · ${catShort(h.category)}** (${h.recurrenceRisk.toUpperCase()}, ${h.complaintCount}) — ${h.recommendation}`
          )
          .join('\n') +
        (language === 'hi'
          ? '\n\nपूर्ण विवरण के लिए **AI अंतर्दृष्टि** खोलें।'
          : language === 'te'
            ? '\n\nపూర్తి వివరాల కోసం **AI అంతర్దృష్టులు** తెరవండి.'
            : '\n\nVisit **AI Insights** for full trend breakdowns.');
    } else if (
      q.includes('department') || q.includes('workload') ||
      q.includes('विभाग') || q.includes('కార్యభారం') || q.includes('విభాగ')
    ) {
      const rows = departments.map((d) => {
        const count = scoped.filter(
          (c) => c.department_id === d.id && !['resolved', 'withdrawn', 'rejected'].includes(c.status)
        ).length;
        return `• **${d.name} (${d.code})**: ${count} · SLA ${d.sla_hours}h`;
      });
      content =
        (language === 'hi'
          ? 'विभागों में वर्तमान खुला कार्यभार:\n\n'
          : language === 'te'
            ? 'విభాగాల వారీగా ప్రస్తుత పనిభారం:\n\n'
            : 'Current open workload across departments:\n\n') + rows.join('\n');
    } else if (
      q.includes('priority') || q.includes('score') ||
      q.includes('प्राथमिकता') || q.includes('స్కోర్') || q.includes('ప్రాధాన్యత')
    ) {
      content =
        language === 'hi'
          ? 'प्राथमिकता स्कोर (0–100) पूरी तरह व्याख्यायित और योगात्मक है:\n• गंभीरता (32 अंक तक)\n• सार्वजनिक सुरक्षा प्रभाव (18 अंक तक)\n• स्कूल/अस्पताल/ट्रांज़िट निकटता (15 अंक तक)\n• समुदाय समर्थन (15 अंक तक)\n• लंबित दिन (12 अंक तक)\n• आवृत्ति क्लस्टर (8 अंक तक)'
          : language === 'te'
            ? 'ప్రాధాన్యత స్కోర్ (0–100) పూర్తిగా వివరణాత్మకమైనది:\n• తీవ్రత (32 పాయింట్లు)\n• ప్రజల భద్రత ప్రభావం (18 పాయింట్లు)\n• పాఠశాల/ఆసుపత్రి సామీప్యం (15 పాయింట్లు)\n• సమాజ మద్దతులు (15 పాయింట్లు)\n• పెండింగ్ రోజులు (12 పాయింట్లు)\n• పునరావృత క్లస్టర్ (8 పాయింట్లు)'
            : 'Priority scores (0–100) are explainable and additive:\n• Severity (up to 32 pts)\n• Public safety impact (up to 18 pts)\n• Proximity to schools/hospitals/transit (up to 15 pts)\n• Community confirmations (up to 15 pts)\n• Days unresolved (up to 12 pts)\n• Recurrence cluster (up to 8 pts)\n\nAuthorities can override any score with a mandatory logged reason.';
    } else {
      const pendingVerify = scoped.filter((c) => c.status === 'resolution_submitted').length;
      content =
        language === 'hi'
          ? `सारांश: **${open.length}** खुली शिकायतें, **${critical.length}** अति गंभीर, और **${pendingVerify}** समाधान सत्यापन हेतु लंबित हैं।`
          : language === 'te'
            ? `సారాంశం: **${open.length}** తెరిచి ఉన్నవి, **${critical.length}** తీవ్రమైనవి, మరియు **${pendingVerify}** ధృవీకరణకు పెండింగ్‌లో ఉన్నాయి.`
            : `Executive Snapshot: **${open.length}** open complaints, **${critical.length}** critical, and **${pendingVerify}** awaiting resolution verification. Ask me to summarize critical items, department workload, or hotspot clusters.`;
    }
  }

  return {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'assistant',
    content,
    timestamp: new Date().toISOString(),
    language,
    suggestions: getSuggestedPrompts(user.role, language),
    disclaimer,
  };
}
