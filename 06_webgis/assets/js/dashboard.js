(function () {
  "use strict";

  const KECAMATAN_BALAM = [
    "Bumi Waras", "Enggal", "Kedamaian", "Kedaton", "Kemiling", "Labuhan Ratu",
    "Langkapura", "Panjang", "Rajabasa", "Sukabumi", "Sukarame",
    "Tanjung Karang Barat", "Tanjung Karang Pusat", "Tanjung Karang Timur",
    "Tanjung Senang", "Teluk Betung Barat", "Teluk Betung Selatan",
    "Teluk Betung Timur", "Teluk Betung Utara", "Way Halim"
  ];

  const SEVERITY_BADGE = {
    "Meninggal Dunia": "md",
    "Luka Berat": "lb",
    "Luka Ringan": "lr",
    "Kerugian Materi": "km"
  };

  const LOCAL_STORAGE_KEY = "webgis_balam_2026_override";

  let pickerMap;
  let pickerMarker;
  let existingLayer;
  let boundaryLayer;
  let allFeatures = [];
  let apiAvailable = false;
  let mysqlAvailable = false;
  let writeRequiresMysql = true;
  let csrfToken = "";

  const $ = (id) => document.getElementById(id);

  function showToast(message, isError) {
    const el = $("toast");
    el.textContent = message;
    el.classList.toggle("error", Boolean(isError));
    el.classList.remove("hidden");
    clearTimeout(el._timer);
    el._timer = setTimeout(function () {
      el.classList.add("hidden");
    }, 4200);
  }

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

  function todayValue() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }

  function populateKecamatanSelect() {
    const select = $("inpKecamatan");
    select.innerHTML = '<option value="">-- Pilih Kecamatan --</option>';
    KECAMATAN_BALAM.forEach(function (kecamatan) {
      const option = document.createElement("option");
      option.value = kecamatan;
      option.textContent = kecamatan;
      select.appendChild(option);
    });
  }

  function initPickerMap() {
    pickerMap = L.map("pickerMap", {
      center: [-5.4150, 105.2620],
      zoom: 12
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(pickerMap);

    if (window.BATAS_KECAMATAN_DATA && Array.isArray(window.BATAS_KECAMATAN_DATA.features)) {
      boundaryLayer = L.geoJSON(window.BATAS_KECAMATAN_DATA, {
        style: {
          color: "#0f5257",
          weight: 1,
          opacity: 0.45,
          fillOpacity: 0.02
        }
      }).addTo(pickerMap);
    }

    existingLayer = L.layerGroup().addTo(pickerMap);

    pickerMap.on("click", function (event) {
      setCoordinates(event.latlng.lat, event.latlng.lng, false);
    });

    $("inpLat").addEventListener("change", syncMarkerFromInputs);
    $("inpLng").addEventListener("change", syncMarkerFromInputs);

    $("btnLocateMe").addEventListener("click", function () {
      if (!navigator.geolocation) {
        showToast("Browser tidak mendukung geolokasi.", true);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        function (position) {
          setCoordinates(position.coords.latitude, position.coords.longitude, true);
          showToast("Koordinat GPS perangkat berhasil diambil.");
        },
        function () {
          showToast("Gagal mendapatkan lokasi GPS.", true);
        }
      );
    });
  }

  function setCoordinates(lat, lng, panTo) {
    const nLat = Number(lat);
    const nLng = Number(lng);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return;

    $("inpLat").value = nLat.toFixed(6);
    $("inpLng").value = nLng.toFixed(6);

    if (pickerMarker) {
      pickerMarker.setLatLng([nLat, nLng]);
    } else {
      pickerMarker = L.marker([nLat, nLng], { draggable: true }).addTo(pickerMap);
      pickerMarker.on("dragend", function (event) {
        const point = event.target.getLatLng();
        setCoordinates(point.lat, point.lng, false);
      });
    }

    if (panTo) {
      pickerMap.setView([nLat, nLng], 15);
    }
  }

  function syncMarkerFromInputs() {
    const lat = parseFloat($("inpLat").value);
    const lng = parseFloat($("inpLng").value);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setCoordinates(lat, lng, true);
    }
  }

  function updateLukaTotal() {
    const berat = Math.max(0, parseInt($("inpLukaBerat").value || "0", 10));
    const ringan = Math.max(0, parseInt($("inpLukaRingan").value || "0", 10));
    $("inpLuka").value = String(berat + ringan);
  }

  async function checkBackendAndAuth() {
    const dot = $("storageDot");
    const text = $("storageText");
    const hint = $("formHint");

    try {
      const logoutResponse = await fetch("api/auth.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
        cache: "no-store"
      });
      if (!logoutResponse.ok) throw new Error("HTTP " + logoutResponse.status);
      const logoutData = await logoutResponse.json();
      if (logoutData.status !== "success") throw new Error("Unable to clear existing admin session.");

      const response = await fetch("api/auth.php", { cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      if (data.authenticated) throw new Error("Existing admin session is still active.");

      apiAvailable = true;
      mysqlAvailable = Boolean(data.mysql_available);
      writeRequiresMysql = Boolean(data.write_requires_mysql);
      csrfToken = data.csrf_token || "";

      dot.className = "status-dot online";
      if (mysqlAvailable) {
        text.textContent = "PHP + MySQL Aktif";
      } else {
        text.textContent = "PHP + GeoJSON Aktif";
      }

      if (writeRequiresMysql && !mysqlAvailable) {
        hint.textContent = "MySQL belum aktif. Nyalakan MySQL di Laragon agar dapat menambah/edit/hapus data." + (data.mysql_error ? " (" + data.mysql_error + ")" : "");
        hint.style.color = "#b45309";
        hint.classList.remove("hidden");
      } else {
        hint.textContent = "";
        hint.style.color = "";
        hint.classList.add("hidden");
      }

      $("authOverlay").classList.remove("hidden");
      $("btnLogout").classList.add("hidden");
    } catch (error) {
      apiAvailable = false;
      mysqlAvailable = false;
      dot.className = "status-dot local";
      text.textContent = "Mode Preview Lokal (Non-PHP)";
      hint.textContent = "Dashboard admin memerlukan server PHP. Peta publik tetap dapat dibuka tanpa login.";
      hint.style.color = "#b45309";
      hint.classList.add("hidden");
      $("authOverlay").classList.remove("hidden");
      $("btnLogout").classList.add("hidden");
      $("authError").textContent = "Tidak dapat memverifikasi sesi admin. Pastikan server PHP aktif.";
      $("authError").classList.remove("hidden");
    }
  }

  async function loadPoints() {
    let rawFeatures = [];

    if (apiAvailable) {
      try {
        const response = await fetch("api/geojson.php", { cache: "no-store" });
        const json = await response.json();
        rawFeatures = json.features || [];
        if (json.source_engine === "mysql") {
          $("storageText").textContent = "PHP + MySQL Aktif";
        } else {
          $("storageText").textContent = "PHP + GeoJSON Aktif";
        }
      } catch (error) {
        rawFeatures = (window.KECELAKAAN_DATA && window.KECELAKAAN_DATA.features) || [];
      }
    } else {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        try {
          rawFeatures = JSON.parse(saved).features || [];
        } catch (error) {
          rawFeatures = [];
        }
      }
      if (!rawFeatures.length) {
        rawFeatures = (window.KECELAKAAN_DATA && window.KECELAKAAN_DATA.features) || [];
      }
    }

    allFeatures = rawFeatures.filter(function (feature) {
      const props = feature.properties || {};
      return props.kategori !== "kerja";
    });

    renderKPI();
    renderExistingMarkers();
    renderTable();
  }

  function renderKPI() {
    let md = 0;
    let luka = 0;
    const kecamatan = new Set();

    allFeatures.forEach(function (feature) {
      const props = feature.properties || {};
      md += Number(props.korban_md || props.meninggal || 0);
      luka += Number(props.korban_luka || ((Number(props.luka_berat || 0)) + (Number(props.luka_ringan || 0))));
      if (props.kecamatan && props.kecamatan !== "-") {
        kecamatan.add(props.kecamatan);
      }
    });

    $("dashStatTotal").textContent = String(allFeatures.length);
    $("dashStatMd").textContent = String(md);
    $("dashStatLuka").textContent = String(luka);
    $("dashStatKec").textContent = String(kecamatan.size);
  }

  function renderExistingMarkers() {
    existingLayer.clearLayers();
    allFeatures.forEach(function (feature) {
      const coords = feature.geometry && feature.geometry.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;

      const props = feature.properties || {};
      const lat = Number(coords[1]);
      const lng = Number(coords[0]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      L.circleMarker([lat, lng], {
        radius: 5,
        color: "#0f5257",
        weight: 1.5,
        fillColor: "#14b8a6",
        fillOpacity: 0.75
      })
        .bindTooltip(
          "<strong>" + escapeHtml(props.id_kasus || props.id_kejadian || "") + "</strong><br>" +
          escapeHtml(props.lokasi_jalan || props.ruas_jalan || ""),
          { sticky: true }
        )
        .addTo(existingLayer);
    });
  }

  function renderTable() {
    const tbody = $("pointsTableBody");
    const query = ($("tableSearch").value || "").trim().toLowerCase();

    const rows = allFeatures.filter(function (feature) {
      if (!query) return true;
      const props = feature.properties || {};
      const haystack = [
        props.id_kasus, props.id_kejadian, props.tanggal, props.lokasi_jalan,
        props.ruas_jalan, props.kecamatan, props.kelurahan, props.jenis_laka,
        props.keparahan, props.kendaraan, props.kronologi
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    });

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Tidak ada titik yang sesuai dengan filter.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (feature) {
      const props = feature.properties || {};
      const id = props.id_kasus || props.id_kejadian || "TANPA-ID";
      const lokasi = props.lokasi_jalan || props.ruas_jalan || "-";
      const keparahan = props.keparahan || "Kerugian Materi";
      const badgeClass = SEVERITY_BADGE[keparahan] || "km";
      const md = Number(props.korban_md || props.meninggal || 0);
      const luka = Number(props.korban_luka || ((Number(props.luka_berat || 0)) + (Number(props.luka_ringan || 0))));
      const coords = (feature.geometry && feature.geometry.coordinates) || [0, 0];

      return [
        "<tr>",
        "  <td>",
        '    <span class="cell-id">' + escapeHtml(id) + "</span>",
        '    <span class="cell-date">' + escapeHtml(props.tanggal || "-") + "</span>",
        "  </td>",
        "  <td>",
        '    <span class="cell-loc">' + escapeHtml(lokasi) + "</span>",
        '    <span class="cell-kec">Kec. ' + escapeHtml(props.kecamatan || "-") + "</span>",
        "  </td>",
        "  <td>",
        '    <span class="badge ' + badgeClass + '">' + escapeHtml(keparahan) + "</span>",
        '    <span class="cell-kec">' + escapeHtml(props.jenis_laka || "-") + "</span>",
        "  </td>",
        "  <td><span>" + md + " MD &middot; " + luka + " Luka</span></td>",
        '  <td class="cell-coord">' + Number(coords[1]).toFixed(5) + ",<br>" + Number(coords[0]).toFixed(5) + "</td>",
        "  <td>",
        '    <div class="row-actions">',
        '      <button type="button" class="btn-table" data-edit="' + escapeHtml(id) + '">Edit</button>',
        '      <button type="button" class="btn-table del" data-del="' + escapeHtml(id) + '">Hapus</button>',
        "    </div>",
        "  </td>",
        "</tr>"
      ].join("");
    }).join("");

    tbody.querySelectorAll("[data-edit]").forEach(function (button) {
      button.addEventListener("click", function () {
        startEdit(button.getAttribute("data-edit"));
      });
    });

    tbody.querySelectorAll("[data-del]").forEach(function (button) {
      button.addEventListener("click", function () {
        deletePoint(button.getAttribute("data-del"));
      });
    });
  }

  function startEdit(idKasus) {
    const feature = allFeatures.find(function (item) {
      const props = item.properties || {};
      return (props.id_kasus || props.id_kejadian) === idKasus;
    });
    if (!feature) return;

    const props = feature.properties || {};
    const coords = (feature.geometry && feature.geometry.coordinates) || [105.2620, -5.4150];

    $("inpMode").value = "update";
    $("inpIdKasus").value = idKasus;
    $("formModeKicker").textContent = "MODE EDIT · " + idKasus;
    $("formTitle").textContent = "Perbarui Titik Kejadian";
    $("btnSubmit").textContent = "Simpan Perubahan";
    $("btnCancelEdit").classList.remove("hidden");

    $("inpTanggal").value = props.tanggal || "";
    $("inpWaktu").value = props.waktu || "";
    $("inpLokasi").value = props.lokasi_jalan || props.ruas_jalan || "";
    $("inpKecamatan").value = props.kecamatan || "";
    $("inpKelurahan").value = props.kelurahan && props.kelurahan !== "-" ? props.kelurahan : "";
    $("inpRuas").value = props.ruas_jalan || "";
    $("inpTitikPatokan").value = props.titik_patokan || "";
    $("inpJenis").value = props.jenis_laka || "Laka Roda Dua";
    $("inpKeparahan").value = props.keparahan || "Luka Ringan";
    $("inpMd").value = Number(props.korban_md || props.meninggal || 0);
    $("inpLukaBerat").value = Number(props.luka_berat || 0);
    $("inpLukaRingan").value = Number(props.luka_ringan || 0);
    updateLukaTotal();
    $("inpKendaraan").value = props.kendaraan && props.kendaraan !== "-" ? props.kendaraan : "";
    $("inpKronologi").value = props.kronologi || "";
    $("inpPenyebab").value = props.penyebab_dominan && props.penyebab_dominan !== "-" ? props.penyebab_dominan : "";
    $("inpStatus").value = props.status_verifikasi || "media";
    $("inpSumber").value = props.sumber_berita || "";
    $("inpSumberUrl").value = props.sumber_url || "";
    $("inpSumberSosmed").value = props.sumber_sosmed || "";
    $("inpAkurasi").value = props.akurasi_lokasi || "titik koordinat peta";

    setCoordinates(coords[1], coords[0], true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    $("pointForm").reset();
    $("inpMode").value = "create";
    $("inpIdKasus").value = "";
    $("inpTanggal").value = todayValue();
    $("inpJenis").value = "Laka Roda Dua";
    $("inpKeparahan").value = "Luka Ringan";
    $("inpStatus").value = "media";
    $("inpAkurasi").value = "titik koordinat peta";
    $("inpMd").value = "0";
    $("inpLukaBerat").value = "0";
    $("inpLukaRingan").value = "0";
    updateLukaTotal();
    $("formModeKicker").textContent = "ENTRI BARU";
    $("formTitle").textContent = "Tambah Titik Kejadian";
    $("btnSubmit").textContent = "Simpan Titik ke Peta";
    $("btnCancelEdit").classList.add("hidden");

    if (pickerMarker) {
      pickerMap.removeLayer(pickerMarker);
      pickerMarker = null;
    }
    $("inpLat").value = "";
    $("inpLng").value = "";
  }

  function authHeaders(extra) {
    const headers = Object.assign({}, extra || {});
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }
    return headers;
  }

  async function handleFormSubmit(event) {
    event.preventDefault();

    const lat = parseFloat($("inpLat").value);
    const lng = parseFloat($("inpLng").value);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      showToast("Silakan klik peta untuk menentukan koordinat titik terlebih dahulu.", true);
      return;
    }

    const lukaBerat = Math.max(0, parseInt($("inpLukaBerat").value || "0", 10));
    const lukaRingan = Math.max(0, parseInt($("inpLukaRingan").value || "0", 10));
    const payload = {
      mode: $("inpMode").value,
      id_kasus: $("inpIdKasus").value,
      tanggal: $("inpTanggal").value,
      waktu: $("inpWaktu").value,
      lokasi_jalan: $("inpLokasi").value,
      kecamatan: $("inpKecamatan").value,
      kelurahan: $("inpKelurahan").value,
      ruas_jalan: $("inpRuas").value,
      titik_patokan: $("inpTitikPatokan").value,
      jenis_laka: $("inpJenis").value,
      keparahan: $("inpKeparahan").value,
      korban_md: parseInt($("inpMd").value || "0", 10),
      luka_berat: lukaBerat,
      luka_ringan: lukaRingan,
      korban_luka: lukaBerat + lukaRingan,
      kendaraan: $("inpKendaraan").value,
      kronologi: $("inpKronologi").value,
      penyebab_dominan: $("inpPenyebab").value,
      status_verifikasi: $("inpStatus").value,
      sumber_berita: $("inpSumber").value,
      sumber_url: $("inpSumberUrl").value,
      sumber_sosmed: $("inpSumberSosmed").value,
      akurasi_lokasi: $("inpAkurasi").value,
      latitude: lat,
      longitude: lng
    };

    if (apiAvailable) {
      const submit = $("btnSubmit");
      submit.disabled = true;
      try {
        const response = await fetch("api/save.php", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(payload)
        });
        const result = await response.json();

        if (response.status === 401) {
          $("authOverlay").classList.remove("hidden");
          showToast(result.message || "Sesi berakhir. Silakan login kembali.", true);
          return;
        }
        if (!response.ok || result.status === "error") {
          showToast(result.message || "Gagal menyimpan data.", true);
          return;
        }

        showToast(result.message || "Data berhasil disimpan.", result.status === "warning");
        resetForm();
        await loadPoints();
      } catch (error) {
        showToast("Terjadi gangguan koneksi ke server PHP.", true);
      } finally {
        submit.disabled = false;
      }
      return;
    }

    const id = payload.id_kasus || ("KCL-BLM-2026-" + Math.random().toString(36).substring(2, 8).toUpperCase());
    const feature = {
      type: "Feature",
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: Object.assign({}, payload, {
        id_kasus: id,
        id_kejadian: id,
        jenis_laka_asli: "",
        kategori: "lalin"
      })
    };
    const index = allFeatures.findIndex(function (item) {
      const props = item.properties || {};
      return (props.id_kasus || props.id_kejadian) === id;
    });
    if (index >= 0) allFeatures[index] = feature;
    else allFeatures.unshift(feature);

    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({
      type: "FeatureCollection",
      features: allFeatures
    }));
    showToast("Tersimpan di browser. Jalankan PHP + MySQL untuk simpan permanen.", true);
    resetForm();
    renderKPI();
    renderExistingMarkers();
    renderTable();
  }

  async function deletePoint(idKasus) {
    if (!confirm("Hapus titik kejadian " + idKasus + " secara permanen?")) return;

    if (apiAvailable) {
      try {
        const response = await fetch("api/delete.php", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ id_kasus: idKasus })
        });
        const result = await response.json();

        if (response.status === 401) {
          $("authOverlay").classList.remove("hidden");
          showToast(result.message || "Sesi berakhir. Silakan login kembali.", true);
          return;
        }
        if (!response.ok || result.status === "error") {
          showToast(result.message || "Gagal menghapus titik.", true);
          return;
        }

        showToast(result.message || "Titik dihapus.", result.status === "warning");
        if ($("inpIdKasus").value === idKasus) resetForm();
        await loadPoints();
      } catch (error) {
        showToast("Gagal menghubungi server PHP.", true);
      }
      return;
    }

    allFeatures = allFeatures.filter(function (feature) {
      const props = feature.properties || {};
      return (props.id_kasus || props.id_kejadian) !== idKasus;
    });
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({
      type: "FeatureCollection",
      features: allFeatures
    }));
    showToast("Titik dihapus dari penyimpanan lokal.", true);
    renderKPI();
    renderExistingMarkers();
    renderTable();
  }

  function exportGeoJSON() {
    const collection = {
      type: "FeatureCollection",
      features: allFeatures
    };
    const blob = new Blob([JSON.stringify(collection, null, 2)], { type: "application/geo+json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "kecelakaan_bandar_lampung_2026_updated.geojson";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function initAuthEvents() {
    $("loginForm").addEventListener("submit", async function (event) {
      event.preventDefault();
      $("authError").classList.add("hidden");

      try {
        const response = await fetch("api/auth.php", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "login",
            username: $("loginUser").value,
            password: $("loginPass").value
          })
        });
        const data = await response.json();

        if (!response.ok) {
          $("authError").textContent = data.message || "Login gagal.";
          $("authError").classList.remove("hidden");
          return;
        }

        csrfToken = data.csrf_token || csrfToken;
        $("authOverlay").classList.add("hidden");
        $("btnLogout").classList.remove("hidden");
        showToast("Selamat datang, " + (data.username || "Admin") + ".");
        await loadPoints();
      } catch (error) {
        $("authError").textContent = "Tidak dapat terhubung ke api/auth.php.";
        $("authError").classList.remove("hidden");
      }
    });

    $("btnLogout").addEventListener("click", async function () {
      try {
        await fetch("api/auth.php", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ action: "logout" })
        });
      } catch (error) {
        // Tetap muat ulang halaman meskipun logout jaringan gagal.
      }
      location.reload();
    });
  }

  async function boot() {
    populateKecamatanSelect();
    initPickerMap();
    initAuthEvents();

    $("inpTanggal").value = todayValue();
    $("pointForm").addEventListener("submit", handleFormSubmit);
    $("btnCancelEdit").addEventListener("click", resetForm);
    $("tableSearch").addEventListener("input", renderTable);
    $("btnExportGeojson").addEventListener("click", exportGeoJSON);
    $("inpLukaBerat").addEventListener("input", updateLukaTotal);
    $("inpLukaRingan").addEventListener("input", updateLukaTotal);

    await checkBackendAndAuth();
    await loadPoints();
  }

  boot();
})();
