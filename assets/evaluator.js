(function () {
  const profile = {
    positiveSignals: [
      { key: "담양", weight: 14, axis: "region", reason: "담양 소재 기업으로 지역 보조사업 명분이 강합니다." },
      { key: "전남", weight: 12, axis: "region", reason: "전라남도 소재 기업 대상 사업과 맞습니다." },
      { key: "식품", weight: 12, axis: "manufacturing", reason: "식품 제조업 직접 관련성이 있습니다." },
      { key: "제조", weight: 10, axis: "manufacturing", reason: "제조기업 지원 논리에 맞습니다." },
      { key: "김치", weight: 14, axis: "manufacturing", reason: "7월 이후 김치류 생산 계획과 직접 연결됩니다." },
      { key: "소스", weight: 8, axis: "manufacturing", reason: "현재 생산 중인 소스류 제품군과 맞습니다." },
      { key: "HACCP", weight: 15, axis: "quality", reason: "김치ㆍ소스 제조장의 위생관리와 인증 취득 필요성이 큽니다." },
      { key: "위생", weight: 10, axis: "quality", reason: "식품 제조장 위생설비 개선 과제로 설득 가능합니다." },
      { key: "인증", weight: 10, axis: "quality", reason: "HACCP, ISO, ESG 인증 준비 목적과 맞습니다." },
      { key: "ISO", weight: 8, axis: "quality", reason: "품질ㆍ식품안전 경영체계 구축과 연결됩니다." },
      { key: "ESG", weight: 7, axis: "quality", reason: "친환경 포장, 지역 원재료, 안전경영 과제로 확장할 수 있습니다." },
      { key: "6차산업", weight: 10, axis: "rural", reason: "지역 농산물 기반 제조ㆍ판매 구조와 연결됩니다." },
      { key: "농촌융복합", weight: 10, axis: "rural", reason: "농촌융복합산업 인증ㆍ판로 지원 가능성이 있습니다." },
      { key: "스마트공장", weight: 12, axis: "manufacturing", reason: "Lot, 온도, 품질, 재고 데이터 관리 과제로 연결됩니다." },
      { key: "판로", weight: 9, axis: "market", reason: "김치ㆍ소스 제품 판매채널 확대와 맞습니다." },
      { key: "마케팅", weight: 8, axis: "market", reason: "상세페이지, 패키지, 콘텐츠 개선에 활용 가능합니다." },
      { key: "수출", weight: 6, axis: "market", reason: "K-푸드와 김치류 해외 판로 과제로 확장 가능합니다." },
      { key: "보조", weight: 10, axis: "grant", reason: "융자보다 우선해야 하는 보조사업 성격입니다." },
      { key: "지원금", weight: 10, axis: "grant", reason: "직접 지원금 가능성이 있어 우선순위가 높습니다." },
      { key: "시설", weight: 8, axis: "grant", reason: "제조장ㆍHACCP 시설개선 과제와 연결됩니다." }
    ],
    negativeSignals: [
      { key: "융자", weight: 28, reason: "보조금보다 우선순위가 낮은 융자성 사업입니다." },
      { key: "대출", weight: 28, reason: "대출성 사업은 이번 목적과 거리가 있습니다." },
      { key: "예비창업", weight: 20, reason: "기존 법인ㆍ제조기업과 맞지 않을 수 있습니다." },
      { key: "소상공인 전용", weight: 16, reason: "중소 제조기업 대상이 아닐 수 있습니다." },
      { key: "관광", weight: 10, reason: "제조ㆍ인증 과제와 직접성이 낮을 수 있습니다." },
      { key: "농업인", weight: 8, reason: "농업인ㆍ농업법인 전용일 수 있어 자격 확인이 필요합니다." }
    ]
  };

  window.TAEYOUNG_EVALUATOR = { evaluate, profile };

  function evaluate(item) {
    const text = normalizeText(item);
    const reasons = [];
    const risks = [];
    const axes = { region: 0, manufacturing: 0, quality: 0, rural: 0, market: 0, grant: 0, deadline: 0 };
    let score = 34;

    for (const signal of profile.positiveSignals) {
      if (text.includes(signal.key.toLowerCase())) {
        score += signal.weight;
        axes[signal.axis] += signal.weight;
        if (!reasons.includes(signal.reason)) reasons.push(signal.reason);
      }
    }

    for (const signal of profile.negativeSignals) {
      if (text.includes(signal.key.toLowerCase())) {
        score -= signal.weight;
        if (!risks.includes(signal.reason)) risks.push(signal.reason);
      }
    }

    const deadline = deadlineAssessment(item);
    score += deadline.scoreDelta;
    axes.deadline += deadline.axisScore;
    if (deadline.reason) reasons.push(deadline.reason);
    if (deadline.risk) risks.push(deadline.risk);

    if (hasBoth(text, "김치", "haccp")) {
      score += 12;
      reasons.push("김치류 생산과 HACCP 준비가 동시에 맞물려 최우선 과제로 볼 수 있습니다.");
    }
    if (hasAny(text, ["담양", "전남"]) && hasAny(text, ["식품", "김치", "소스"])) {
      score += 9;
      reasons.push("지역성과 식품 제조업 포지션이 함께 살아납니다.");
    }
    if (hasAny(text, ["6차산업", "농촌융복합"]) && hasAny(text, ["지역", "농산물", "담양", "전남"])) {
      score += 8;
      reasons.push("지역 농산물 활용 논리로 6차산업 지원 가능성을 검토할 수 있습니다.");
    }

    score = clamp(score, 0, 100);
    const grade = gradeFor(score, item, text);
    return {
      score,
      grade,
      decision: decisionFor(grade, risks, item),
      reasons: unique(reasons).slice(0, 6),
      risks: unique(risks).slice(0, 5),
      axes: normalizeAxes(axes),
      documents: documentsFor(text),
      action: actionFor(grade, item, text),
      oneLine: oneLineFor(grade, score)
    };
  }

  function normalizeText(item) {
    return [
      item.title,
      item.agency,
      item.operator,
      item.region,
      item.category,
      item.benefit,
      item.fit,
      item.action,
      item.description,
      item.sourceName
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  function deadlineAssessment(item) {
    if (!item.endDate) return { scoreDelta: -2, axisScore: 0, risk: "마감일이 없어 원문 확인이 필요합니다." };
    if (item.status === "watch") return { scoreDelta: 7, axisScore: 14, reason: "반복ㆍ수시 공고 감시 대상으로 관리하기 좋습니다." };
    const today = startOfDay(new Date());
    const end = parseDate(item.endDate);
    const days = Math.ceil((end.getTime() - today.getTime()) / 86400000);
    if (days < 0) return { scoreDelta: -18, axisScore: 0, risk: `마감이 ${Math.abs(days)}일 지났습니다. 차기 공고 대비로 관리하십시오.` };
    if (days <= 7) return { scoreDelta: 2, axisScore: 10, reason: "마감이 임박해 즉시 의사결정이 필요합니다." };
    if (days <= 30) return { scoreDelta: 7, axisScore: 16, reason: "서류와 견적을 정리할 현실적인 여유가 있습니다." };
    return { scoreDelta: 5, axisScore: 12, reason: "중장기 준비 대상으로 관리하기 좋습니다." };
  }

  function gradeFor(score, item, text) {
    if (text.includes("융자") || text.includes("대출")) return score >= 70 ? "C" : "D";
    if (score >= 85) return "A";
    if (score >= 70) return "B";
    if (score >= 55) return "C";
    return "D";
  }

  function decisionFor(grade, risks, item) {
    if (grade === "A") return "즉시 지원 검토";
    if (grade === "B") return "요건 확인 후 신청 준비";
    if (grade === "C") return item.status === "watch" ? "후순위 감시" : "조건 확인";
    if (risks.some((risk) => risk.includes("융자") || risk.includes("대출"))) return "보조사업 후순위";
    return "감시만";
  }

  function actionFor(grade, item, text) {
    if (grade === "A") return "담당자와 예산을 지정하고 원문 공고문, 견적서, 제조장 증빙을 바로 준비하십시오.";
    if (grade === "B") return "신청자격, 자부담, 중복지원 제한을 확인하고 48시간 안에 지원 여부를 결정하십시오.";
    if (grade === "C") return "농업인 전용, 융자성, 지역 제한 등 제외조건을 먼저 확인하십시오.";
    if (hasAny(text, ["융자", "대출"])) return "보조사업 후보가 부족할 때 자부담 보완용으로만 검토하십시오.";
    return "태영식품 핵심목표와 거리가 있어 검색 감시 목록에만 유지하십시오.";
  }

  function documentsFor(text) {
    const docs = ["사업자등록증명", "법인등기부등본", "중소기업확인서", "국세ㆍ지방세 완납증명서", "최근 재무제표"];
    if (hasAny(text, ["식품", "제조", "김치", "소스"])) docs.push("식품제조가공업 영업등록증", "품목제조보고서", "생산공정도");
    if (hasAny(text, ["haccp", "위생", "인증", "iso"])) docs.push("HACCP 준비계획", "위생관리 기준서", "작업장 평면도");
    if (hasAny(text, ["시설", "스마트공장", "제조dx"])) docs.push("시설ㆍ장비 견적서", "현장 사진", "구축 전후 KPI");
    if (hasAny(text, ["6차산업", "농촌융복합", "지역 농산물"])) docs.push("지역 원재료 사용 증빙", "제조ㆍ판매 매출 구조");
    if (hasAny(text, ["판로", "마케팅", "수출", "온라인"])) docs.push("제품 카탈로그", "상품 이미지", "상세페이지", "판매ㆍ납품 계획");
    return unique(docs).slice(0, 14);
  }

  function normalizeAxes(axes) {
    const labels = {
      region: "지역",
      manufacturing: "제조",
      quality: "인증",
      rural: "6차",
      market: "판로",
      grant: "보조성",
      deadline: "마감"
    };
    return Object.entries(axes).map(([key, value]) => ({
      key,
      label: labels[key],
      value: clamp(Math.round((value / 34) * 100), 0, 100)
    }));
  }

  function oneLineFor(grade, score) {
    if (grade === "A") return `A등급 ${score}점: 태영식품 최우선 지원 후보입니다.`;
    if (grade === "B") return `B등급 ${score}점: 요건 확인 후 신청 가치가 큽니다.`;
    if (grade === "C") return `C등급 ${score}점: 조건이 맞을 때만 후순위 검토하십시오.`;
    return `D등급 ${score}점: 보조사업 목적과 거리가 있어 감시만 권장합니다.`;
  }

  function hasAny(text, words) {
    return words.some((word) => text.includes(word.toLowerCase()));
  }

  function hasBoth(text, a, b) {
    return text.includes(a.toLowerCase()) && text.includes(b.toLowerCase());
  }

  function parseDate(dateText) {
    const [year, month, day] = String(dateText).split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function unique(items) {
    return [...new Set(items.filter(Boolean))];
  }
})();
