(function () {
  "use strict";

  const SEVERITY_META = {
    "Meninggal Dunia": { key: "md", color: "#7F1D1D", heat: 1.0 },
    "Luka Berat": { key: "lb", color: "#EA580C", heat: 0.76 },
    "Luka Ringan": { key: "lr", color: "#EAB308", heat: 0.52 },
    "Kerugian Materi": { key: "km", color: "#2563EB", heat: 0.28 }
  };

  const SEVERITY_ORDER = [
    "Meninggal Dunia",
    "Luka Berat",
    "Luka Ringan",
    "Kerugian Materi"
  ];

  const JENIS_ORDER = [
    "Laka Tunggal",
    "Tabrakan Beruntun",
    "Laka Roda Dua",
    "Insiden Kendaraan/Terbakar",
    "Laka Perlintasan Rel"
  ];

  const KECAMATAN_BALAM = [
    "Bumi Waras", "Enggal", "Kedamaian", "Kedaton", "Kemiling", "Labuhan Ratu",
    "Langkapura", "Panjang", "Rajabasa", "Sukabumi", "Sukarame",
    "Tanjung Karang Barat", "Tanjung Karang Pusat", "Tanjung Karang Timur",
    "Tanjung Senang", "Teluk Betung Barat", "Teluk Betung Selatan",
    "Teluk Betung Timur", "Teluk Betung Utara", "Way Halim"
  ];

  // Isi dengan API key CartoDB bila tersedia. Tanpa key, aplikasi memakai
  // Esri World Gray Canvas yang setara agar basemap terang/gelap tetap tampil.
  const CARTO_API_KEY = "";

  const CARTO_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
  const ESRI_ATTRIBUTION = '&copy; <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, &copy; OpenStreetMap contributors';

  const BASEMAPS = {
    osm: {
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    },
    positron: {
      url: CARTO_API_KEY
        ? "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png?api_key=" + encodeURIComponent(CARTO_API_KEY)
        : "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      attribution: CARTO_API_KEY ? CARTO_ATTRIBUTION : ESRI_ATTRIBUTION
    },
    dark: {
      url: CARTO_API_KEY
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png?api_key=" + encodeURIComponent(CARTO_API_KEY)
        : "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      attribution: CARTO_API_KEY ? CARTO_ATTRIBUTION : ESRI_ATTRIBUTION
    }
  };

  const MOTOR_WORDS = [
    "motor",
    "sepeda motor",
    "honda",
    "yamaha",
    "vario",
    "xeon",
    "fazzio",
    "mio",
    "gl pro",
    "beat",
    "pemotor"
  ];

  const state = {
    kecamatan: "all",
    keparahan: new Set(SEVERITY_ORDER),
    jenis: new Set(),
    q: ""
  };

  let map;
  let baseLayer;
  let clusterGroup;
  let heatLayer;
  let boundaryLayer;
  let viralLayer;
  let heatEnabled = false;
  let allFeatures = [];
  let filteredFeatures = [];
  let searchTimer = null;
  let knownJenis = [];
  let refreshInFlight = false;
  let reportMap = null;
  let reportMarker = null;

  const $ = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char];
    });
  }

  function formatDate(value) {
    if (!value) return "-";
    const date = new Date(value + "T00:00:00");
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    });
  }

  function sourceName(url) {
    if (!url) return "Media lokal";
    try {
      const host = new URL(url).hostname.toLowerCase();
      const mapping = [
        ["lampung.idntimes.com", "IDN Times Lampung"],
        ["jakarta.tribunnews.com", "Tribunnews"],
        ["lampung.viva.co.id", "Viva Lampung"],
        ["20.detik.com", "detikcom"],
        ["tapismedia.com", "Tapismedia"],
        ["liputan6.com", "Liputan6"],
        ["tribratanews", "Tribratanews Polda Lampung"]
      ];
      for (const item of mapping) {
        if (host.includes(item[0])) return item[1];
      }
      return host;
    } catch (error) {
      return url;
    }
  }

  function isMotorText(text) {
    const value = String(text || "").toLowerCase();
    return MOTOR_WORDS.some((word) => value.includes(word));
  }

  function mapJenis(props) {
    const existing = props.jenis_laka;
    const valid = JENIS_ORDER.includes(existing);
    if (valid) return existing;

    const original = String(props.jenis_laka_asli || existing || "").toLowerCase();
    const kronologi = String(props.kronologi || "").toLowerCase();
    const kendaraan = String(props.kendaraan || props.kendaraan_terlibat || "").toLowerCase();

    if (kronologi.includes("terbakar") || kendaraan.includes("xenia")) {
      return "Insiden Kendaraan/Terbakar";
    }
    if (original === "kereta") return "Laka Perlintasan Rel";
    if (original === "beruntun") return "Tabrakan Beruntun";
    if (original === "kerja") return "Insiden Kendaraan/Terbakar";
    if (original === "tunggal") {
      return isMotorText(kendaraan) ? "Laka Roda Dua" : "Laka Tunggal";
    }
    if (existing) return existing;
    return "Laka Tunggal";
  }

  function deriveSeverity(props) {
    if (SEVERITY_META[props.keparahan]) return props.keparahan;
    const md = Number(props.korban_md || props.meninggal || 0);
    const lb = Number(props.luka_berat || 0);
    const lr = Number(props.luka_ringan || 0);
    const luka = Number(props.korban_luka || 0);
    if (md > 0) return "Meninggal Dunia";
    if (lb > 0) return "Luka Berat";
    if (lr > 0 || luka > 0) return "Luka Ringan";
    return "Kerugian Materi";
  }

  function buildKronologi(props) {
    if (props.kronologi) return props.kronologi;
    const jalan = props.ruas_jalan || props.lokasi_jalan || "jalan";
    const patokan = props.titik_patokan && props.titik_patokan !== "-" ? " (" + props.titik_patokan + ")" : "";
    const penyebab = props.penyebab_dominan || "belum diketahui";
    const jenis = String(props.jenis_laka_asli || props.jenis_laka || "kecelakaan");
    return jenis.charAt(0).toUpperCase() + jenis.slice(1) + " di " + jalan + patokan + "; dugaan penyebab: " + penyebab + ".";
  }

  function normalizeFeature(feature) {
    if (!feature || !feature.geometry || !Array.isArray(feature.geometry.coordinates)) {
      return null;
    }
    const props = feature.properties || {};
    const lng = Number(feature.geometry.coordinates[0]);
    const lat = Number(feature.geometry.coordinates[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    const jalan = props.lokasi_jalan || props.ruas_jalan || "Lokasi tidak tercatat";
    const patokan = props.titik_patokan && props.titik_patokan !== "-" ? props.titik_patokan : "";
    const lokasi = props.lokasi_jalan || (patokan ? jalan + " (" + patokan + ")" : jalan);
    const sumberUrl = props.sumber_url || (String(props.sumber_berita || "").startsWith("http") ? props.sumber_berita : "");
    const sumber = props.sumber_url
      ? (props.sumber_berita || sourceName(props.sumber_url))
      : (String(props.sumber_berita || "").startsWith("http") ? sourceName(props.sumber_berita) : (props.sumber_berita || "Media lokal"));

    return {
      id: props.id_kasus || props.id_kejadian || "TANPA-ID",
      tanggal: props.tanggal || "",
      waktu: props.waktu || "",
      lokasi: lokasi,
      kecamatan: props.kecamatan || "-",
      kelurahan: props.kelurahan || "-",
      jenis: mapJenis(props),
      keparahan: deriveSeverity(props),
      korban_md: Number(props.korban_md || props.meninggal || 0),
      korban_luka: Number(props.korban_luka || ((Number(props.luka_berat || 0)) + (Number(props.luka_ringan || 0)))),
      kendaraan: props.kendaraan || props.kendaraan_terlibat || "-",
      kronologi: buildKronologi(props),
      sumber: sumber,
      sumber_url: sumberUrl,
      status: props.status_verifikasi || "media",
      akurasi: props.akurasi_lokasi || "estimasi",
      kategori: props.kategori || "lalin",
      lat: lat,
      lng: lng,
      raw: props
    };
  }

  function getLatLng(feature) {
    return [feature.lat, feature.lng];
  }

  function markerIcon(severity) {
    const meta = SEVERITY_META[severity] || SEVERITY_META["Kerugian Materi"];
    return L.divIcon({
      className: "",
      html: '<div class="severity-marker ' + meta.key + '"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -11]
    });
  }

  function viralIcon() {
    return L.divIcon({
      className: "",
      html: '<div class="viral-marker"></div>',
      iconSize: [15, 15],
      iconAnchor: [7, 7],
      popupAnchor: [0, -9]
    });
  }

  function popupHtml(feature) {
    const meta = SEVERITY_META[feature.keparahan] || SEVERITY_META["Kerugian Materi"];
    const badges = [
      '<span class="badge ' + meta.key + '">' + escapeHtml(feature.keparahan) + "</span>"
    ];

    if (feature.status === "sosmed") {
      badges.push('<span class="badge sosmed">Sosmed</span>');
    } else if (feature.status === "terverifikasi polisi") {
      badges.push('<span class="badge verify">Terverifikasi Polisi</span>');
    } else if (feature.status === "dugaan") {
      badges.push('<span class="badge dugaan">Dugaan</span>');
    } else {
      badges.push('<span class="badge media">Sumber Media</span>');
    }

    const source = feature.sumber_url
      ? '<a href="' + escapeHtml(feature.sumber_url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(feature.sumber) + "</a>"
      : escapeHtml(feature.sumber);

    const waktu = feature.waktu ? escapeHtml(feature.waktu) + " WIB" : "Tidak tercatat";
    const kelurahan = feature.kelurahan && feature.kelurahan !== "-" ? " &middot; Kel. " + escapeHtml(feature.kelurahan) : "";

    return [
      '<div class="popup-card">',
      '  <div class="popup-head">',
      '    <div class="popup-kicker"><span>' + escapeHtml(feature.id) + "</span><span>" + escapeHtml(formatDate(feature.tanggal)) + "</span></div>",
      "    <h4>" + escapeHtml(feature.lokasi) + "</h4>",
      "    <p>Kec. " + escapeHtml(feature.kecamatan) + kelurahan + "</p>",
      "  </div>",
      '  <div class="popup-body">',
      '    <div class="popup-badges">' + badges.join("") + "</div>",
      '    <dl class="popup-grid">',
      '      <div class="popup-row"><dt>Tanggal</dt><dd>' + escapeHtml(formatDate(feature.tanggal)) + "</dd></div>",
      '      <div class="popup-row"><dt>Waktu</dt><dd>' + waktu + "</dd></div>",
      '      <div class="popup-row"><dt>Jenis</dt><dd>' + escapeHtml(feature.jenis) + "</dd></div>",
      '      <div class="popup-row"><dt>Kendaraan</dt><dd>' + escapeHtml(feature.kendaraan) + "</dd></div>",
      '      <div class="popup-row"><dt>Korban</dt><dd>' + feature.korban_md + " meninggal, " + feature.korban_luka + " luka</dd></div>",
      '      <div class="popup-row"><dt>Akurasi</dt><dd>' + escapeHtml(feature.akurasi) + "</dd></div>",
      "    </dl>",
      '    <p class="popup-kronologi">' + escapeHtml(feature.kronologi) + "</p>",
      '    <p class="popup-source">Sumber: ' + source + "</p>",
      "  </div>",
      "</div>"
    ].join("");
  }

  function viralPopupHtml(props) {
    const source = props.sumber
      ? '<a href="' + escapeHtml(props.sumber) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(sourceName(props.sumber)) + "</a>"
      : "Media sosial";
    return [
      '<div class="popup-card">',
      '  <div class="popup-head popup-viral">',
      '    <div class="popup-kicker"><span>' + escapeHtml(props.id_konten || "KONTEN VIRAL") + "</span><span>" + escapeHtml(formatDate(props.tanggal)) + "</span></div>",
      "    <h4>" + escapeHtml(props.ruas_jalan || "Konten viral / risiko") + "</h4>",
      "    <p>" + escapeHtml(props.kecamatan || "-") + "</p>",
      "  </div>",
      '  <div class="popup-body">',
      '    <div class="popup-badges"><span class="badge sim">Konten Risiko</span><span class="badge media">' + escapeHtml(props.status_verifikasi || "media") + "</span></div>",
      '    <p class="popup-kronologi">' + escapeHtml(props.deskripsi || "-") + "</p>",
      '    <p class="popup-source">Jenis: ' + escapeHtml(props.jenis_konten || "-") + " &middot; Sumber: " + source + "</p>",
      "  </div>",
      "</div>"
    ].join("");
  }

  function initMap() {
    map = L.map("map", {
      center: [-5.4150, 105.2620],
      zoom: 13,
      zoomControl: false,
      preferCanvas: true
    });

    baseLayer = L.tileLayer(BASEMAPS.osm.url, {
      attribution: BASEMAPS.osm.attribution,
      maxZoom: 19
    }).addTo(map);

    L.control.zoom({ position: "bottomleft" }).addTo(map);

    clusterGroup = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 52,
      spiderfyOnMaxZoom: true,
      disableClusteringAtZoom: 18,
      removeOutsideVisibleBounds: true
    }).addTo(map);
  }

  function setBasemap(key) {
    if (baseLayer) map.removeLayer(baseLayer);
    const config = BASEMAPS[key] || BASEMAPS.osm;
    baseLayer = L.tileLayer(config.url, {
      attribution: config.attribution,
      maxZoom: 19
    }).addTo(map);
    baseLayer.bringToBack();
  }

  function addMarker(feature) {
    const marker = L.marker(getLatLng(feature), {
      icon: markerIcon(feature.keparahan),
      title: feature.lokasi,
      riseOnHover: true
    });
    marker.bindPopup(popupHtml(feature), {
      maxWidth: 360,
      minWidth: 290,
      autoPanPadding: [22, 22]
    });
    clusterGroup.addLayer(marker);
  }

  function renderMarkers() {
    clusterGroup.clearLayers();
    filteredFeatures.forEach(addMarker);
    updateHeat();
  }

  function updateHeat() {
    if (heatLayer) {
      map.removeLayer(heatLayer);
      heatLayer = null;
    }
    if (!heatEnabled) return;

    const points = filteredFeatures.map(function (feature) {
      const meta = SEVERITY_META[feature.keparahan] || SEVERITY_META["Kerugian Materi"];
      return [feature.lat, feature.lng, meta.heat];
    });

    heatLayer = L.heatLayer(points, {
      radius: 32,
      blur: 24,
      maxZoom: 17,
      minOpacity: 0.35,
      gradient: {
        0.2: "#2563EB",
        0.45: "#EAB308",
        0.7: "#EA580C",
        1.0: "#7F1D1D"
      }
    }).addTo(map);
  }

  function updateStats() {
    const total = filteredFeatures.length;
    const md = filteredFeatures.reduce(function (sum, feature) {
      return sum + feature.korban_md;
    }, 0);
    const luka = filteredFeatures.reduce(function (sum, feature) {
      return sum + feature.korban_luka;
    }, 0);

    $("statTotal").textContent = String(total);
    $("statMd").textContent = String(md);
    $("statLuka").textContent = String(luka);
    $("resultCount").textContent = total + " titik";
  }

  function getFiltered() {
    const query = state.q.trim().toLowerCase();
    return allFeatures.filter(function (feature) {
      if (state.kecamatan !== "all" && feature.kecamatan !== state.kecamatan) return false;
      if (!state.keparahan.has(feature.keparahan)) return false;
      if (!state.jenis.has(feature.jenis)) return false;
      if (query) {
        const haystack = [
          feature.id,
          feature.lokasi,
          feature.kecamatan,
          feature.kelurahan,
          feature.jenis,
          feature.kendaraan,
          feature.kronologi,
          feature.sumber
        ].join(" ").toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  function applyFilters() {
    filteredFeatures = getFiltered();
    renderMarkers();
    updateStats();
  }

  function addCheckbox(container, value, count, checked, onChange) {
    const label = document.createElement("label");
    label.className = "check-row";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.checked = checked;
    input.addEventListener("change", onChange);

    const text = document.createElement("span");
    text.textContent = value;

    const badge = document.createElement("span");
    badge.className = "count";
    badge.textContent = String(count);

    label.appendChild(input);
    label.appendChild(text);
    label.appendChild(badge);
    container.appendChild(label);
    return input;
  }

  function populateFilters() {
    const kecamatanSelect = $("filterKecamatan");
    const kecamatanList = Array.from(new Set(allFeatures.map((feature) => feature.kecamatan)))
      .filter((value) => value && value !== "-")
      .sort((a, b) => a.localeCompare(b, "id"));

    if (state.kecamatan !== "all" && !kecamatanList.includes(state.kecamatan)) {
      state.kecamatan = "all";
    }

    kecamatanSelect.innerHTML = '<option value="all">Semua Kecamatan</option>';
    kecamatanList.forEach(function (kecamatan) {
      const option = document.createElement("option");
      option.value = kecamatan;
      option.textContent = kecamatan;
      kecamatanSelect.appendChild(option);
    });
    kecamatanSelect.value = state.kecamatan;
    kecamatanSelect.onchange = function () {
      state.kecamatan = kecamatanSelect.value;
      applyFilters();
    };

    const keparahanContainer = $("filterKeparahan");
    keparahanContainer.innerHTML = "";
    SEVERITY_ORDER.forEach(function (severity) {
      const count = allFeatures.filter((feature) => feature.keparahan === severity).length;
      addCheckbox(keparahanContainer, severity, count, state.keparahan.has(severity), function (event) {
        if (event.target.checked) state.keparahan.add(severity);
        else state.keparahan.delete(severity);
        applyFilters();
      });
    });

    const jenisContainer = $("filterJenis");
    jenisContainer.innerHTML = "";
    const jenisList = Array.from(new Set(allFeatures.map((feature) => feature.jenis)));
    jenisList.sort(function (a, b) {
      const indexA = JENIS_ORDER.indexOf(a);
      const indexB = JENIS_ORDER.indexOf(b);
      if (indexA !== -1 || indexB !== -1) {
        return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB);
      }
      return a.localeCompare(b, "id");
    });

    const previousJenis = new Set(state.jenis);
    const wasAllJenisSelected = state.jenis.size >= knownJenis.length;
    state.jenis = new Set(wasAllJenisSelected
      ? jenisList
      : jenisList.filter((jenis) => previousJenis.has(jenis)));

    jenisList.forEach(function (jenis) {
      const count = allFeatures.filter((feature) => feature.jenis === jenis).length;
      addCheckbox(jenisContainer, jenis, count, state.jenis.has(jenis), function (event) {
        if (event.target.checked) state.jenis.add(jenis);
        else state.jenis.delete(jenis);
        applyFilters();
      });
    });
    knownJenis = jenisList;
  }

  function resetFilters() {
    state.kecamatan = "all";
    state.keparahan = new Set(SEVERITY_ORDER);
    state.jenis = new Set(Array.from(new Set(allFeatures.map((feature) => feature.jenis))));
    state.q = "";

    $("filterKecamatan").value = "all";
    $("searchInput").value = "";
    $("filterKeparahan").querySelectorAll("input").forEach(function (input) {
      input.checked = true;
    });
    $("filterJenis").querySelectorAll("input").forEach(function (input) {
      input.checked = true;
    });
    applyFilters();
  }

  function initOptionalLayers() {
    const boundaryData = window.BATAS_KECAMATAN_DATA;
    const viralData = window.KONTEN_VIRAL_DATA;

    if (boundaryData && Array.isArray(boundaryData.features)) {
      boundaryLayer = L.geoJSON(boundaryData, {
        style: {
          color: "#475569",
          weight: 1.2,
          opacity: 0.72,
          fillColor: "#0f766e",
          fillOpacity: 0.035,
          dashArray: "4 4"
        },
        onEachFeature: function (feature, layer) {
          const name = feature.properties && feature.properties.NAMOBJ;
          if (name) layer.bindTooltip(name, { sticky: true, direction: "top" });
        }
      });
    } else {
      $("toggleBoundary").disabled = true;
    }

    if (viralData && Array.isArray(viralData.features)) {
      viralLayer = L.geoJSON(viralData, {
        pointToLayer: function (feature, latlng) {
          return L.marker(latlng, { icon: viralIcon(), riseOnHover: true });
        },
        onEachFeature: function (feature, layer) {
          layer.bindPopup(viralPopupHtml(feature.properties || {}), {
            maxWidth: 340,
            minWidth: 280,
            autoPanPadding: [22, 22]
          });
        }
      });
    } else {
      $("toggleViral").disabled = true;
    }
  }

  function toggleHeat(checked) {
    heatEnabled = checked;
    updateHeat();
  }

  function toggleBoundary(checked) {
    if (!boundaryLayer) return;
    if (checked) boundaryLayer.addTo(map);
    else map.removeLayer(boundaryLayer);
  }

  function toggleViral(checked) {
    if (!viralLayer) return;
    if (checked) viralLayer.addTo(map);
    else map.removeLayer(viralLayer);
  }

  function closeMobileSidebar() {
    $("app").classList.remove("sidebar-open");
  }

  function openSidebar() {
    const app = $("app");
    if (window.matchMedia("(max-width: 900px)").matches) {
      app.classList.add("sidebar-open");
    } else {
      app.classList.remove("sidebar-collapsed");
      setTimeout(function () { map.invalidateSize(); }, 280);
    }
  }

  function closeSidebar() {
    const app = $("app");
    if (window.matchMedia("(max-width: 900px)").matches) {
      app.classList.remove("sidebar-open");
    } else {
      app.classList.add("sidebar-collapsed");
      setTimeout(function () { map.invalidateSize(); }, 280);
    }
  }

  function getReportContacts() {
    const contacts = window.KONTAK_ADMIN || {};
    return {
      nama: contacts.nama || "Admin WebGIS Laka",
      whatsapp: String(contacts.whatsapp || "").replace(/\D/g, ""),
      whatsappLabel: contacts.whatsappLabel || contacts.whatsapp || "",
      instagram: contacts.instagram || "",
      instagramLabel: contacts.instagramLabel || "Instagram Admin",
      email: contacts.email || "",
      jam: contacts.jam || ""
    };
  }

  function reportToday() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }

  function reportFieldValue(id) {
    const field = $(id);
    return field ? String(field.value || "").trim() : "";
  }

  function reportNumber(id) {
    return Math.max(0, parseInt(reportFieldValue(id) || "0", 10) || 0);
  }

  function reportCoordinates() {
    const lat = parseFloat(reportFieldValue("reportLat"));
    const lng = parseFloat(reportFieldValue("reportLng"));
    return {
      lat: lat,
      lng: lng,
      valid: Number.isFinite(lat) && Number.isFinite(lng)
    };
  }

  function reportMapsLink() {
    const coords = reportCoordinates();
    if (!coords.valid) return "";
    return "https://www.google.com/maps?q=" + coords.lat.toFixed(6) + "," + coords.lng.toFixed(6);
  }

  function updateReportLukaTotal() {
    const total = reportNumber("reportLukaBerat") + reportNumber("reportLukaRingan");
    $("reportLukaTotal").value = String(total);
  }

  function buildReportMessage() {
    const coords = reportCoordinates();
    const lines = [
      "Laporan kecelakaan:",
      "Tanggal: " + (reportFieldValue("reportTanggal") || "-"),
      "Waktu: " + (reportFieldValue("reportWaktu") || "-"),
      "Lokasi/Jalan: " + (reportFieldValue("reportLokasi") || "-"),
      "Kecamatan: " + (reportFieldValue("reportKecamatan") || "-"),
      "Kelurahan: " + (reportFieldValue("reportKelurahan") || "-"),
      "Ruas Jalan: " + (reportFieldValue("reportRuas") || "-"),
      "Titik Patokan: " + (reportFieldValue("reportTitikPatokan") || "-"),
      "Jenis: " + (reportFieldValue("reportJenis") || "-"),
      "Keparahan: " + (reportFieldValue("reportKeparahan") || "-"),
      "Korban Meninggal: " + reportNumber("reportMd"),
      "Luka Berat: " + reportNumber("reportLukaBerat"),
      "Luka Ringan: " + reportNumber("reportLukaRingan"),
      "Total Luka: " + (reportNumber("reportLukaBerat") + reportNumber("reportLukaRingan")),
      "Kendaraan: " + (reportFieldValue("reportKendaraan") || "-"),
      "Kronologi: " + (reportFieldValue("reportKronologi") || "-"),
      "Penyebab Dominan: " + (reportFieldValue("reportPenyebab") || "-"),
      "Akurasi Lokasi: " + (reportFieldValue("reportAkurasi") || "-"),
      "Sumber/Akun: " + (reportFieldValue("reportSumber") || "-"),
      "URL Sumber: " + (reportFieldValue("reportSumberUrl") || "-"),
      "Sumber Sosmed: " + (reportFieldValue("reportSumberSosmed") || "-"),
      "Status: dugaan (laporan warga)",
      "Koordinat: " + (coords.valid ? coords.lat.toFixed(6) + ", " + coords.lng.toFixed(6) : "-"),
      "Google Maps: " + (reportMapsLink() || "-"),
      "Foto: saya lampirkan di chat ini"
    ];
    return lines.join("\n");
  }

  function refreshReportPreview() {
    const text = buildReportMessage();
    $("reportTemplate").textContent = text;
    return text;
  }

  function setReportStatus(message, isError) {
    const status = $("reportStatus");
    status.textContent = message || "";
    status.classList.toggle("error", Boolean(isError));
  }

  function validateReportForm() {
    const missing = [];
    if (!reportFieldValue("reportTanggal")) missing.push("tanggal");
    if (!reportFieldValue("reportLokasi")) missing.push("lokasi jalan");
    if (!reportFieldValue("reportKecamatan")) missing.push("kecamatan");
    if (!reportCoordinates().valid) missing.push("titik lokasi (klik peta atau gunakan lokasi saya)");

    if (missing.length) {
      setReportStatus("Lengkapi: " + missing.join(", ") + ".", true);
      return false;
    }
    return true;
  }

  function populateReportKecamatan() {
    const select = $("reportKecamatan");
    select.innerHTML = '<option value="">-- Pilih Kecamatan --</option>';
    KECAMATAN_BALAM.forEach(function (kecamatan) {
      const option = document.createElement("option");
      option.value = kecamatan;
      option.textContent = kecamatan;
      select.appendChild(option);
    });
  }

  function initReportMap() {
    if (reportMap || typeof L === "undefined" || !$("reportMap")) return;

    reportMap = L.map("reportMap", {
      center: [-5.4150, 105.2620],
      zoom: 12
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(reportMap);

    if (window.BATAS_KECAMATAN_DATA && Array.isArray(window.BATAS_KECAMATAN_DATA.features)) {
      L.geoJSON(window.BATAS_KECAMATAN_DATA, {
        style: {
          color: "#0a0a0a",
          weight: 1.2,
          opacity: 0.45,
          fillOpacity: 0.02
        }
      }).addTo(reportMap);
    }

    reportMap.on("click", function (event) {
      setReportCoordinates(event.latlng.lat, event.latlng.lng, false);
    });
  }

  function setReportCoordinates(lat, lng, panTo) {
    const nLat = Number(lat);
    const nLng = Number(lng);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return;

    $("reportLat").value = nLat.toFixed(6);
    $("reportLng").value = nLng.toFixed(6);

    if (reportMap) {
      if (reportMarker) {
        reportMarker.setLatLng([nLat, nLng]);
      } else {
        reportMarker = L.marker([nLat, nLng], { draggable: true }).addTo(reportMap);
        reportMarker.on("dragend", function (event) {
          const point = event.target.getLatLng();
          setReportCoordinates(point.lat, point.lng, false);
        });
      }
      if (panTo) reportMap.setView([nLat, nLng], 16);
    }

    refreshReportPreview();
  }

  function openReportModal() {
    if (!$("reportTanggal").value) $("reportTanggal").value = reportToday();
    refreshReportPreview();
    setReportStatus("");
    $("reportModal").classList.remove("hidden");
    $("reportModal").setAttribute("aria-hidden", "false");
    document.body.classList.add("report-open");

    initReportMap();
    setTimeout(function () {
      if (reportMap) reportMap.invalidateSize();
      $("closeReportModal").focus();
    }, 80);
  }

  function closeReportModal() {
    $("reportModal").classList.add("hidden");
    $("reportModal").setAttribute("aria-hidden", "true");
    document.body.classList.remove("report-open");
  }

  function fallbackCopyText(text, successMessage) {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    area.style.pointerEvents = "none";
    document.body.appendChild(area);
    area.focus();
    area.select();

    try {
      const copied = document.execCommand("copy");
      setReportStatus(copied ? successMessage : "Gagal menyalin laporan. Salin manual dari kotak preview.", !copied);
    } catch (error) {
      setReportStatus("Gagal menyalin laporan. Salin manual dari kotak preview.", true);
    } finally {
      document.body.removeChild(area);
    }
  }

  function copyText(text, successMessage) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(function () { setReportStatus(successMessage); })
        .catch(function () { fallbackCopyText(text, successMessage); });
      return;
    }
    fallbackCopyText(text, successMessage);
  }

  function copyReportTemplate() {
    copyText(refreshReportPreview(), "Format laporan disalin. Tempel di WhatsApp/Instagram/email.");
  }

  function sendReportWhatsApp(event) {
    event.preventDefault();
    if (!validateReportForm()) return;

    const contacts = getReportContacts();
    if (!contacts.whatsapp) {
      setReportStatus("Nomor WhatsApp admin belum diatur.", true);
      return;
    }

    const text = refreshReportPreview();
    const url = "https://wa.me/" + contacts.whatsapp + "?text=" + encodeURIComponent(text);
    window.open(url, "_blank", "noopener");
    setReportStatus("WhatsApp dibuka. Kirim pesan dan lampirkan foto lokasi.");
  }

  function sendReportInstagram() {
    if (!validateReportForm()) return;

    const contacts = getReportContacts();
    if (!contacts.instagram) {
      setReportStatus("Akun Instagram admin belum diatur.", true);
      return;
    }

    const text = refreshReportPreview();
    window.open(contacts.instagram, "_blank", "noopener");
    copyText(text, "Pesan laporan disalin. Tempel di DM Instagram dan lampirkan foto.");
  }

  function sendReportEmail() {
    if (!validateReportForm()) return;

    const contacts = getReportContacts();
    if (!contacts.email) {
      setReportStatus("Email admin belum diatur.", true);
      return;
    }

    const text = refreshReportPreview();
    window.location.href = "mailto:" + contacts.email +
      "?subject=" + encodeURIComponent("Laporan Kecelakaan - WebGIS Bandar Lampung") +
      "&body=" + encodeURIComponent(text);
    setReportStatus("Aplikasi email dibuka. Lampirkan foto sebelum mengirim.");
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setReportStatus("Browser tidak mendukung geolokasi. Klik peta untuk memilih titik.", true);
      return;
    }

    const button = $("useMyLocation");
    const originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = "Mengambil lokasi...";

    navigator.geolocation.getCurrentPosition(
      function (position) {
        setReportCoordinates(position.coords.latitude, position.coords.longitude, true);
        setReportStatus("Lokasi ditambahkan ke form laporan.");
        button.disabled = false;
        button.textContent = originalLabel;
      },
      function () {
        setReportStatus("Gagal mengambil lokasi. Izinkan akses lokasi atau klik peta manual.", true);
        button.disabled = false;
        button.textContent = originalLabel;
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  function resetReportForm() {
    $("publicReportForm").reset();
    $("reportTanggal").value = reportToday();
    $("reportJenis").value = "Laka Roda Dua";
    $("reportKeparahan").value = "Luka Ringan";
    $("reportAkurasi").value = "titik koordinat peta";
    $("reportMd").value = "0";
    $("reportLukaBerat").value = "0";
    $("reportLukaRingan").value = "0";
    $("reportLat").value = "";
    $("reportLng").value = "";

    if (reportMarker && reportMap) {
      reportMap.removeLayer(reportMarker);
      reportMarker = null;
    }
    if (reportMap) reportMap.setView([-5.4150, 105.2620], 12);

    updateReportLukaTotal();
    refreshReportPreview();
    setReportStatus("Form laporan dikosongkan.");
  }

  function initReportUI() {
    if (!$("reportModal")) return;

    populateReportKecamatan();
    $("reportTanggal").value = reportToday();
    updateReportLukaTotal();

    ["openReportTopbar", "openReportSidebar"].forEach(function (id) {
      const button = $(id);
      if (button) button.addEventListener("click", openReportModal);
    });

    $("publicReportForm").addEventListener("submit", sendReportWhatsApp);
    $("sendReportInstagram").addEventListener("click", sendReportInstagram);
    $("sendReportEmail").addEventListener("click", sendReportEmail);
    $("copyReportTemplate").addEventListener("click", copyReportTemplate);
    $("resetReportForm").addEventListener("click", resetReportForm);
    $("useMyLocation").addEventListener("click", useMyLocation);

    $("publicReportForm").addEventListener("input", function (event) {
      if (event.target.id === "reportLukaBerat" || event.target.id === "reportLukaRingan") {
        updateReportLukaTotal();
      }
      refreshReportPreview();
    });
    $("publicReportForm").addEventListener("change", refreshReportPreview);

    $("closeReportModal").addEventListener("click", closeReportModal);
    $("reportModal").addEventListener("click", function (event) {
      if (event.target === $("reportModal")) closeReportModal();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !$("reportModal").classList.contains("hidden")) {
        closeReportModal();
      }
    });

    refreshReportPreview();
  }

  function initUI() {
    $("collapseSidebar").addEventListener("click", closeSidebar);
    $("openSidebar").addEventListener("click", openSidebar);
    $("sidebarBackdrop").addEventListener("click", closeMobileSidebar);
    $("resetFilter").addEventListener("click", resetFilters);

    $("searchInput").addEventListener("input", function (event) {
      clearTimeout(searchTimer);
      const value = event.target.value;
      searchTimer = setTimeout(function () {
        state.q = value;
        applyFilters();
      }, 180);
    });

    document.querySelectorAll('input[name="basemap"]').forEach(function (input) {
      input.addEventListener("change", function (event) {
        setBasemap(event.target.value);
      });
    });

    $("toggleHeat").addEventListener("change", function (event) {
      toggleHeat(event.target.checked);
    });
    $("toggleBoundary").addEventListener("change", function (event) {
      toggleBoundary(event.target.checked);
    });
    $("toggleViral").addEventListener("change", function (event) {
      toggleViral(event.target.checked);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMobileSidebar();
    });

    window.addEventListener("resize", function () {
      if (!window.matchMedia("(max-width: 900px)").matches) {
        closeMobileSidebar();
      }
      map.invalidateSize();
    });

    initReportUI();
  }

  function setEngineBadge(engine, detail) {
    const badge = $("dataEngineBadge");
    if (!badge) return;

    badge.className = "engine-badge";
    badge.removeAttribute("title");

    if (engine === "mysql") {
      badge.textContent = "MYSQL LIVE";
      badge.classList.add("mysql");
      badge.title = detail || "Data peta dibaca langsung dari MySQL.";
    } else if (engine === "geojson") {
      badge.textContent = "GEOJSON FILE";
      badge.classList.add("geojson");
      badge.title = detail || "MySQL tidak tersedia; data dibaca dari berkas GeoJSON.";
    } else if (engine === "static-js") {
      badge.textContent = "STATIC FALLBACK";
      badge.classList.add("geojson");
      badge.title = detail || "API dan GeoJSON tidak dapat diakses; memakai data JavaScript lokal.";
    } else if (engine === "error") {
      badge.textContent = "GAGAL MEMUAT";
      badge.classList.add("error");
      badge.title = detail || "Data terbaru gagal dimuat.";
    } else {
      badge.textContent = "MEMUAT DATA...";
      badge.title = "Sedang mengambil data terbaru.";
    }
  }

  async function fetchJson(url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  async function loadPublicData() {
    try {
      const json = await fetchJson("api/geojson.php");
      if (json && Array.isArray(json.features) && json.source_engine) {
        return {
          data: json,
          engine: json.source_engine === "mysql" ? "mysql" : "geojson",
          detail: json.mysql_error || ""
        };
      }
    } catch (error) {
      // Lanjut ke fallback GeoJSON statis.
    }

    try {
      const json = await fetchJson("data/kecelakaan_bandar_lampung_2026_web.geojson");
      if (json && Array.isArray(json.features) && json.features.length) {
        return { data: json, engine: "geojson" };
      }
    } catch (error) {
      // Lanjut ke fallback JavaScript lokal.
    }

    return {
      data: window.KECELAKAAN_DATA || null,
      engine: "static-js"
    };
  }

  async function loadData(isInitial) {
    if (isInitial) setEngineBadge("loading");

    const result = await loadPublicData();
    const features = result.data && Array.isArray(result.data.features) ? result.data.features : [];

    allFeatures = features
      .map(normalizeFeature)
      .filter(Boolean)
      .filter(function (feature) {
        return feature.kategori !== "kerja";
      });

    if (!allFeatures.length) {
      const apiAnswered = result.engine === "mysql" || result.engine === "geojson";
      setEngineBadge(result.engine, result.detail);
      populateFilters();
      applyFilters();
      if (apiAnswered) {
        if (isInitial) {
          $("loading").innerHTML = "<span>Belum ada titik kejadian pada sumber data. Tambahkan data melalui dashboard.</span>";
        }
        return true;
      }
      if (isInitial) {
        $("loading").innerHTML = "<span>Data kecelakaan tidak ditemukan. Periksa API, GeoJSON, atau berkas JavaScript.</span>";
      }
      setEngineBadge("error", "Tidak ada fitur kecelakaan yang bisa ditampilkan.");
      return false;
    }

    setEngineBadge(result.engine, result.detail);
    populateFilters();
    applyFilters();
    return true;
  }

  async function refreshData() {
    if (refreshInFlight) return;
    refreshInFlight = true;

    const button = $("refreshData");
    const originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = "Memuat...";

    try {
      const ok = await loadData(false);
      if (!ok) {
        button.textContent = "Gagal Memuat";
      } else {
        button.textContent = "Data Diperbarui";
      }
    } finally {
      setTimeout(function () {
        button.disabled = false;
        button.textContent = originalLabel;
        refreshInFlight = false;
      }, 1100);
    }
  }

  async function boot() {
    initMap();
    initUI();

    $("refreshData").addEventListener("click", refreshData);

    const ok = await loadData(true);
    if (!ok) return;

    initOptionalLayers();
    $("loading").classList.add("hidden");
    setTimeout(function () { map.invalidateSize(); }, 120);
  }

  boot();
})();
