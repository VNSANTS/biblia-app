package com.biblia.deestudo.audio.diagnostic;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

import com.biblia.deestudo.audio.AndroidStudyCatalogDatabase;
import com.biblia.deestudo.audio.BibleAssetRepository;
import com.biblia.deestudo.audio.NativeStudyAudioItem;
import com.biblia.deestudo.audio.NativeStudyAudioRepository;
import com.biblia.deestudo.audio.StudyAudioSegment;
import com.biblia.deestudo.audio.StudyAudioSegmentBuilder;
import com.biblia.deestudo.audio.StudyCatalogAssetInstaller;
import com.biblia.deestudo.audio.StudyCatalogRecord;
import com.biblia.deestudo.audio.StudyCatalogRepository;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Diagnóstico visual isolado do flavor nativeDiagnostic. */
public final class NativeDiagnosticActivity extends AppCompatActivity {
    private static final String[] BIBLE_VERSIONS = {"acf", "alm1911", "blivre", "onbv"};
    private static final int TOTAL_STUDIES = StudyCatalogRepository.EXPECTED_STUDY_COUNT;
    private static final int TOTAL_VARIANT_STUDIES = TOTAL_STUDIES * BIBLE_VERSIONS.length;
    private static final int ERROR_DETAILS_LIMIT = 30;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private final Object reportLock = new Object();
    private final StringBuilder reportText = new StringBuilder();

    private TextView statusView;
    private TextView reportView;
    private ProgressBar progressBar;
    private Button runButton;
    private Button cancelButton;
    private Button copyButton;
    private volatile Thread diagnosticThread;
    private volatile boolean running;
    private volatile boolean destroyed;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setTitle("Diagnóstico de Áudio Nativo");
        setContentView(createContentView());
        appendReport("Diagnóstico nativo pronto. A verificação completa percorre 2.103 estudos "
                + "nas quatro versões, carregando um estudo por vez.");
        appendReport("A execução valida catálogo, leitura bíblica e segmentos; não reproduz "
                + "áudio e não substitui a paridade JavaScript/Java do teste host-side.");
    }

    private View createContentView() {
        int padding = dp(16);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(padding, padding, padding, padding);

        TextView title = new TextView(this);
        title.setText("Diagnóstico de Áudio Nativo");
        title.setTextSize(22);
        title.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(title, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        TextView description = new TextView(this);
        description.setText("SQLite local, quatro versões bíblicas e construção progressiva "
                + "dos segmentos. A varredura roda em segundo plano e pode ser cancelada.");
        description.setTextSize(14);
        LinearLayout.LayoutParams descriptionParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        descriptionParams.topMargin = dp(8);
        root.addView(description, descriptionParams);

        statusView = new TextView(this);
        statusView.setText("Aguardando execução");
        statusView.setTextSize(14);
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        statusParams.topMargin = dp(16);
        root.addView(statusView, statusParams);

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(TOTAL_VARIANT_STUDIES);
        progressBar.setProgress(0);
        root.addView(progressBar, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(12)));

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams actionsParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        actionsParams.topMargin = dp(12);
        root.addView(actions, actionsParams);

        runButton = new Button(this);
        runButton.setText("Executar diagnóstico completo");
        runButton.setOnClickListener(view -> startDiagnostics());
        actions.addView(runButton, new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        cancelButton = new Button(this);
        cancelButton.setText("Cancelar");
        cancelButton.setEnabled(false);
        cancelButton.setOnClickListener(view -> requestCancellation());
        LinearLayout.LayoutParams cancelParams = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 0.55f);
        cancelParams.leftMargin = dp(6);
        actions.addView(cancelButton, cancelParams);

        copyButton = new Button(this);
        copyButton.setText("Copiar relatório");
        copyButton.setOnClickListener(view -> copyReport());
        root.addView(copyButton, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        reportView = new TextView(this);
        reportView.setTextSize(13);
        reportView.setTextIsSelectable(true);
        reportView.setPadding(dp(8), dp(8), dp(8), dp(8));
        scroll.addView(reportView, new ScrollView.LayoutParams(
                ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams scrollParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f);
        scrollParams.topMargin = dp(8);
        root.addView(scroll, scrollParams);
        return root;
    }

    private void startDiagnostics() {
        if (running || destroyed) return;
        running = true;
        cancelRequested.set(false);
        synchronized (reportLock) {
            reportText.setLength(0);
        }
        reportView.setText("");
        progressBar.setProgress(0);
        statusView.setText("Preparando catálogo e verificações...");
        runButton.setEnabled(false);
        cancelButton.setEnabled(true);
        executor.execute(this::runDiagnostics);
    }

    private void requestCancellation() {
        cancelRequested.set(true);
        Thread active = diagnosticThread;
        if (active != null) active.interrupt();
        cancelButton.setEnabled(false);
        statusView.setText("Cancelamento solicitado; aguardando a operação atual terminar...");
    }

    private void runDiagnostics() {
        diagnosticThread = Thread.currentThread();
        DiagnosticSummary summary = new DiagnosticSummary();
        long startedAt = SystemClock.elapsedRealtime();
        try {
            Context appContext = getApplicationContext();
            appendReport("Início: " + System.currentTimeMillis() + " (relógio do dispositivo)");

            File catalogFile = runInstallCheck(appContext, summary);
            if (catalogFile == null) {
                finishRun(summary, startedAt, false);
                return;
            }
            ensureNotCancelled();

            if (!runIntegrityCheck(catalogFile, summary)) {
                finishRun(summary, startedAt, false);
                return;
            }
            ensureNotCancelled();

            if (!runMetadataAndQueryChecks(catalogFile, summary)) {
                finishRun(summary, startedAt, false);
                return;
            }

            setProgress(0, TOTAL_VARIANT_STUDIES, "Iniciando varredura das quatro versões...");
            for (int versionIndex = 0; versionIndex < BIBLE_VERSIONS.length; versionIndex++) {
                ensureNotCancelled();
                String version = BIBLE_VERSIONS[versionIndex];
                try {
                    runVersionScan(appContext, catalogFile, version,
                            versionIndex * TOTAL_STUDIES, summary);
                } catch (CancellationException cancelled) {
                    throw cancelled;
                } catch (Exception error) {
                    summary.fail("Varredura nativa " + version.toUpperCase(Locale.ROOT), error);
                }
            }
            finishRun(summary, startedAt, true);
        } catch (CancellationException cancelled) {
            appendReport("CANCELADO: " + cancelled.getMessage());
            finishRun(summary, startedAt, false);
        } catch (Exception error) {
            summary.fail("Falha geral", error);
            appendReport("Falha geral: " + describe(error));
            finishRun(summary, startedAt, false);
        } finally {
            diagnosticThread = null;
        }
    }

    private File runInstallCheck(Context context, DiagnosticSummary summary) {
        long started = SystemClock.elapsedRealtime();
        appendReport("[EXECUTANDO] Instalação/publicação privada do SQLite...");
        try {
            ensureNotCancelled();
            File file = StudyCatalogAssetInstaller.install(context);
            if (!file.isFile()) throw new IOException("O instalador não retornou um arquivo regular.");
            summary.pass("Instalação do catálogo", elapsed(started));

            String physicalHash = sha256(file);
            if (!StudyCatalogAssetInstaller.EXPECTED_FILE_SHA256.equals(physicalHash)) {
                throw new IOException("SHA-256 físico divergente: " + physicalHash);
            }
            summary.pass("Hash SHA-256 físico", physicalHash + "; " + file.length()
                    + " bytes; " + elapsed(started));
            return file;
        } catch (CancellationException cancelled) {
            throw cancelled;
        } catch (Exception error) {
            summary.fail("Instalação/hash físico do catálogo", error);
            return null;
        }
    }

    private boolean runIntegrityCheck(File file, DiagnosticSummary summary) {
        long started = SystemClock.elapsedRealtime();
        appendReport("[EXECUTANDO] PRAGMA integrity_check...");
        SQLiteDatabase database = null;
        try {
            ensureNotCancelled();
            database = SQLiteDatabase.openDatabase(file.getAbsolutePath(), null,
                    SQLiteDatabase.OPEN_READONLY | SQLiteDatabase.NO_LOCALIZED_COLLATORS);
            try (Cursor cursor = database.rawQuery("PRAGMA integrity_check", null)) {
                if (!cursor.moveToFirst() || !"ok".equalsIgnoreCase(cursor.getString(0))) {
                    throw new IOException("PRAGMA integrity_check não retornou ok.");
                }
            }
            summary.pass("Integridade SQLite", "PRAGMA integrity_check = ok; " + elapsed(started));
            return true;
        } catch (CancellationException cancelled) {
            throw cancelled;
        } catch (Exception error) {
            summary.fail("Integridade SQLite", error);
            return false;
        } finally {
            if (database != null) database.close();
        }
    }

    private boolean runMetadataAndQueryChecks(File file, DiagnosticSummary summary) {
        long started = SystemClock.elapsedRealtime();
        appendReport("[EXECUTANDO] Schema, metadados, contagem e consultas representativas...");
        try {
            ensureNotCancelled();
            Map<String, String> metadata = readMetadata(file);
            requireMetadata(metadata, "schema_version",
                    String.valueOf(StudyCatalogRepository.EXPECTED_SCHEMA_VERSION));
            requireMetadata(metadata, "study_count", String.valueOf(TOTAL_STUDIES));
            requireMetadata(metadata, "catalog_sha256",
                    StudyCatalogRepository.EXPECTED_CATALOG_SHA256);
            requireMetadata(metadata, "order", "book_index,chapter_index,start_verse_index");

            try (StudyCatalogRepository catalog = openCatalog(file)) {
                if (catalog.getStudyCount() != TOTAL_STUDIES) {
                    throw new IOException("Contagem consultada diverge de " + TOTAL_STUDIES + ".");
                }
                int[] samples = {0, TOTAL_STUDIES / 2, TOTAL_STUDIES - 1};
                for (int ordinal : samples) {
                    ensureNotCancelled();
                    StudyCatalogRecord byOrdinal = catalog.findByOrdinal(ordinal);
                    if (byOrdinal == null) throw new IOException("Ordinal ausente: " + ordinal);
                    StudyCatalogRecord byKey = catalog.findByStudyKey(byOrdinal.getStudyKey());
                    if (byKey == null || byKey.getOrdinal() != ordinal
                            || !byOrdinal.getStudyKey().equals(byKey.getStudyKey())) {
                        throw new IOException("Consulta por studyKey divergiu no ordinal " + ordinal);
                    }
                    if (byOrdinal.getRelatedReferences().isEmpty()) {
                        throw new IOException("Referências relacionadas ausentes no ordinal " + ordinal);
                    }
                    StudyCatalogRecord next = catalog.findNext(ordinal);
                    if (ordinal == TOTAL_STUDIES - 1) {
                        if (next != null) throw new IOException("Último ordinal retornou próximo estudo.");
                    } else if (next == null || next.getOrdinal() != ordinal + 1) {
                        throw new IOException("Próximo estudo inválido após ordinal " + ordinal);
                    }
                }
                summary.pass("Schema, metadados e consultas", "schema="
                        + metadata.get("schema_version") + ", estudos=" + catalog.getStudyCount()
                        + ", hash lógico=" + catalog.getCatalogSha256()
                        + ", amostras 0/meio/último, studyKey, ordinal, próximo e referências; "
                        + elapsed(started));
            }
            return true;
        } catch (CancellationException cancelled) {
            throw cancelled;
        } catch (Exception error) {
            summary.fail("Schema, metadados e consultas", error);
            return false;
        }
    }

    private void runVersionScan(Context context, File file, String version,
            int progressOffset, DiagnosticSummary summary) throws IOException {
        long started = SystemClock.elapsedRealtime();
        int completed = 0;
        int failedStudies = 0;
        long builtSegments = 0;
        String firstKey = "";
        String lastKey = "";
        appendReport("[EXECUTANDO] Varredura progressiva: " + version.toUpperCase(Locale.ROOT)
                + " (" + TOTAL_STUDIES + " estudos)...");

        StudyCatalogRepository catalog = openCatalog(file);
        BibleAssetRepository bible = new BibleAssetRepository(
                assetPath -> context.getAssets().open(assetPath));
        try (NativeStudyAudioRepository audio = new NativeStudyAudioRepository(catalog, bible)) {
            if (catalog.getStudyCount() != TOTAL_STUDIES) {
                throw new IOException("Contagem de estudos divergente antes da versão " + version);
            }
            for (int ordinal = 0; ordinal < TOTAL_STUDIES; ordinal++) {
                ensureNotCancelled();
                try {
                    NativeStudyAudioItem item = audio.loadByOrdinal(version, ordinal);
                    validateBuiltItem(item, ordinal);
                    builtSegments += item.segments.size();
                    if (ordinal == 0) firstKey = item.study.getStudyKey();
                    if (ordinal == TOTAL_STUDIES - 1) lastKey = item.study.getStudyKey();
                    if (ordinal == 0) verifyDirectBuilderCall(context, version, item);
                } catch (CancellationException cancelled) {
                    throw cancelled;
                } catch (Exception error) {
                    failedStudies++;
                    summary.addDetail("Falha " + version + " ordinal=" + ordinal + ": "
                            + describe(error));
                }
                completed++;
                if (completed % 20 == 0 || completed == TOTAL_STUDIES) {
                    setProgress(progressOffset + completed, TOTAL_VARIANT_STUDIES,
                            version.toUpperCase(Locale.ROOT) + ": estudo " + completed + "/"
                                    + TOTAL_STUDIES + ", segmentos construídos=" + builtSegments);
                }
            }
        }

        String detail = "combinações=" + completed + "/" + TOTAL_STUDIES
                + ", segmentos=" + builtSegments + ", primeiro=" + firstKey
                + ", último=" + lastKey + ", falhas=" + failedStudies
                + ", duração=" + elapsed(started);
        if (failedStudies == 0 && completed == TOTAL_STUDIES) {
            summary.pass("Varredura nativa " + version.toUpperCase(Locale.ROOT), detail);
        } else {
            summary.fail("Varredura nativa " + version.toUpperCase(Locale.ROOT), detail);
        }
    }

    private void validateBuiltItem(NativeStudyAudioItem item, int expectedOrdinal)
            throws IOException {
        if (item == null || item.study == null || item.segments == null || item.segments.isEmpty()) {
            throw new IOException("Estudo/segmentos ausentes.");
        }
        if (item.study.getOrdinal() != expectedOrdinal) {
            throw new IOException("Ordinal retornado " + item.study.getOrdinal()
                    + "; esperado " + expectedOrdinal + ".");
        }
        if (item.segments.get(0).text == null
                || !item.segments.get(0).text.startsWith("Vamos iniciar o estudo de ")) {
            throw new IOException("Anúncio inicial do estudo ausente.");
        }
        StudyAudioSegment ending = item.segments.get(item.segments.size() - 1);
        if (expectedOrdinal == TOTAL_STUDIES - 1) {
            if (item.nextStudy != null || !"Você concluiu todos os estudos bíblicos da fila."
                    .equals(ending.text)) {
                throw new IOException("Anúncio de conclusão final ou próximo estudo inválido.");
            }
        } else {
            if (item.nextStudy == null || item.nextStudy.getOrdinal() != expectedOrdinal + 1
                    || ending.text == null
                    || !ending.text.startsWith("Você concluiu o estudo de ")
                    || !ending.text.contains("Agora vamos continuar com ")) {
                throw new IOException("Transição para o estudo seguinte inválida.");
            }
        }
    }

    private void verifyDirectBuilderCall(Context context, String version,
            NativeStudyAudioItem item) throws IOException {
        List<StudyAudioSegment> directSegments;
        try (BibleAssetRepository bible = new BibleAssetRepository(
                assetPath -> context.getAssets().open(assetPath))) {
            List<String> verses = bible.readChapter(version, item.study);
            directSegments = new StudyAudioSegmentBuilder().build(item.study, verses, item.nextStudy);
        }
        if (directSegments.size() != item.segments.size()) {
            throw new IOException("Builder direto e repositório retornaram quantidades diferentes.");
        }
        for (int i = 0; i < directSegments.size(); i++) {
            StudyAudioSegment direct = directSegments.get(i);
            StudyAudioSegment throughRepository = item.segments.get(i);
            if (!same(direct.text, throughRepository.text)
                    || !same(direct.target, throughRepository.target)) {
                throw new IOException("Builder e repositório divergem no segmento " + i + ".");
            }
        }
        appendReport("Builder Java direto conferido com NativeStudyAudioRepository em "
                + version.toUpperCase(Locale.ROOT) + ", ordinal 0; isso não é comparação "
                + "de paridade com JavaScript.");
    }

    private static boolean same(String left, String right) {
        return left == null ? right == null : left.equals(right);
    }

    private static Map<String, String> readMetadata(File file) throws IOException {
        HashMap<String, String> metadata = new HashMap<>();
        SQLiteDatabase database = null;
        try {
            database = SQLiteDatabase.openDatabase(file.getAbsolutePath(), null,
                    SQLiteDatabase.OPEN_READONLY | SQLiteDatabase.NO_LOCALIZED_COLLATORS);
            try (Cursor cursor = database.rawQuery(
                    "SELECT name, value FROM catalog_metadata", null)) {
                while (cursor.moveToNext()) metadata.put(cursor.getString(0), cursor.getString(1));
            }
            return metadata;
        } catch (RuntimeException error) {
            throw new IOException("Não foi possível ler os metadados SQLite.", error);
        } finally {
            if (database != null) database.close();
        }
    }

    private static void requireMetadata(Map<String, String> metadata, String name, String expected)
            throws IOException {
        String actual = metadata.get(name);
        if (!expected.equals(actual)) {
            throw new IOException("Metadado " + name + " divergente: esperado " + expected
                    + "; recebido " + actual + ".");
        }
    }

    private static StudyCatalogRepository openCatalog(File file) throws IOException {
        return StudyCatalogRepository.open(new AndroidStudyCatalogDatabase(file.getAbsolutePath()));
    }

    private static String sha256(File file) throws IOException {
        final MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException error) {
            throw new IOException("SHA-256 indisponível.", error);
        }
        try (FileInputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[32768];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder hash = new StringBuilder(64);
        for (byte value : digest.digest()) {
            hash.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        }
        return hash.toString();
    }

    private void ensureNotCancelled() {
        if (cancelRequested.get() || Thread.currentThread().isInterrupted()) {
            throw new CancellationException("execução interrompida pelo usuário ou Activity encerrada.");
        }
    }

    private void finishRun(DiagnosticSummary summary, long startedAt, boolean reachedEnd) {
        String finalLine;
        if (cancelRequested.get()) {
            finalLine = "Execução cancelada. Resultados parciais preservados abaixo.";
        } else if (reachedEnd && summary.failed == 0) {
            finalLine = "CONCLUÍDO: todas as verificações passaram.";
        } else if (reachedEnd) {
            finalLine = "CONCLUÍDO COM FALHAS: revise os detalhes do relatório.";
        } else {
            finalLine = "Execução encerrada antes da varredura completa.";
        }
        appendReport(finalLine);
        appendReport("Resultado: aprovados=" + summary.passed + ", reprovados=" + summary.failed
                + ", duração total=" + elapsed(startedAt));
        final String status = finalLine;
        mainHandler.post(() -> {
            if (destroyed) return;
            running = false;
            runButton.setEnabled(true);
            cancelButton.setEnabled(false);
            statusView.setText(status);
        });
    }

    private final class DiagnosticSummary {
        int passed;
        int failed;
        int detailCount;

        void pass(String name, String detail) {
            passed++;
            appendReport("APROVADO — " + name + (detail == null ? "" : ": " + detail));
        }

        void fail(String name, Throwable error) {
            failed++;
            appendReport("REPROVADO — " + name + ": " + describe(error));
        }

        void fail(String name, String detail) {
            failed++;
            appendReport("REPROVADO — " + name + ": " + detail);
        }

        void addDetail(String detail) {
            detailCount++;
            if (detailCount <= ERROR_DETAILS_LIMIT) appendReport("ERRO: " + detail);
            else if (detailCount == ERROR_DETAILS_LIMIT + 1) {
                appendReport("Demais detalhes de erro omitidos no visor; a contagem completa será informada.");
            }
        }
    }

    private void appendReport(String line) {
        final String snapshot;
        synchronized (reportLock) {
            reportText.append(line).append('\n');
            snapshot = reportText.toString();
        }
        mainHandler.post(() -> {
            if (destroyed || reportView == null) return;
            reportView.setText(snapshot);
            if (reportView.getParent() instanceof ScrollView) {
                ((ScrollView) reportView.getParent()).post(() ->
                        ((ScrollView) reportView.getParent()).fullScroll(View.FOCUS_DOWN));
            }
        });
    }

    private void setProgress(int progress, int max, String message) {
        mainHandler.post(() -> {
            if (destroyed || progressBar == null) return;
            progressBar.setMax(Math.max(1, max));
            progressBar.setProgress(Math.min(progress, max));
            statusView.setText(message);
        });
    }

    private void copyReport() {
        String copy;
        synchronized (reportLock) {
            copy = reportText.toString();
        }
        if (copy.trim().isEmpty()) {
            Toast.makeText(this, "Ainda não há relatório para copiar.", Toast.LENGTH_SHORT).show();
            return;
        }
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) {
            Toast.makeText(this, "Área de transferência indisponível.", Toast.LENGTH_SHORT).show();
            return;
        }
        clipboard.setPrimaryClip(ClipData.newPlainText("Diagnóstico de Áudio Nativo", copy));
        Toast.makeText(this, "Relatório copiado.", Toast.LENGTH_SHORT).show();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static String elapsed(long startedAt) {
        return String.format(Locale.ROOT, "%.2f s",
                (SystemClock.elapsedRealtime() - startedAt) / 1000.0d);
    }

    private static String describe(Throwable error) {
        if (error == null) return "erro sem detalhe";
        String message = error.getMessage();
        return error.getClass().getSimpleName() + (message == null || message.trim().isEmpty()
                ? "" : ": " + message);
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        cancelRequested.set(true);
        Thread active = diagnosticThread;
        if (active != null) active.interrupt();
        executor.shutdownNow();
        super.onDestroy();
    }
}
