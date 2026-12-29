const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.stack.slice(0, 250));
    });
    page.on("dialog", (d) => d.accept());
    const dir = "Diretoria de Administração & Finanças - DAF";
    const me = {
      role: "DAF_ADMIN",
      email: "admin@example.org",
      defaultDiretoria: dir,
      canManageUsers: true,
      canEditBudget: true,
      canReembolso: true,
      canPagamento: true,
    };
    const { service, password } = await import("../server/service.mjs");
    const { initial } = await import("../server/rules.mjs");
    const secret = crypto.randomUUID(), temporary = crypto.randomUUID().slice(0,8);
    let db = {
      ...initial(),
      users: [{ ...me, active: true, mustChangePassword:true, hash: await password(temporary) }],
      budget: [
        {
          nome: "Projeto fictício",
          centroCusto: "CC",
          centroReceita: "CR",
          diretoria: dir,
          tag: "PMIMG-PRJ-DAF-2026-01",
        },
        {
          nome: "Segundo projeto",
          centroCusto: "CC2",
          centroReceita: "CR2",
          diretoria: dir,
          tag: "PMIMG-PRJ-DAF-2026-02",
          conta: "C1",
        },
      ],
    };
    db.config.reembolso = { to: [me.email], cc: [], bcc: [] };
    db.config.pagamento = structuredClone(db.config.reembolso);
    const deliveries = [];
    const execute = service(
      {
        read: async () => ({ state: structuredClone(db) }),
        write: async (s) => {
          db = structuredClone(s);
        },
      },
      async (a, d) => {
        if (a === "rename") return {id:d.id, name:d.name};
        if (a === "drive") return { id: "teste", name: d.name, hash: d.hash };
        if (d.type === "requester" && db.calls.length === 2 && d.key.endsWith("Pendente"))
          throw Error("Falha simulada");
        deliveries.push(d);
        return "aceito";
      },
    );
    const handler = async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api") {
        const req = route.request();
        try {
          if (req.postDataJSON().action==="create") await new Promise(resolve=>setTimeout(resolve,400));
          return route.fulfill({
            json: await execute(
              req.postDataJSON(),
              req.headers()["x-daf-session"].slice(7),
            ),
          });
        } catch (e) {
          errors.push(e.message);
          return route.fulfill({ json: { error: e.message } });
        }
      }
      const path =
        url.host === "localhost"
          ? "public" + url.pathname
          : (process.env.LIBS || "/tmp/daflibs") +
            "/" +
            url.pathname.split("/").pop();
      return fs.existsSync(path) ? route.fulfill({ path }) : route.abort();
    };
    await page.route("**/*", handler);
    await page.goto("http://localhost/index.html");
    await page.fill("#loginEmail", me.email);
    await page.fill("#loginPassword",temporary);
    await page.click("#loginForm button");
    await page.waitForSelector("#passwordForm:not(.hidden)",{timeout:3500});
    assert.equal(await page.inputValue("#passEmail"),me.email);
    await page.fill("#newPassword",secret);
    await page.fill("#confirmPassword",secret);
    await page.click("#passwordForm button");
    await page.waitForSelector("#loginForm:not(.hidden)",{timeout:3500});
    await page.fill("#loginPassword", secret);
    await page.click("#loginForm button");
    await page.waitForSelector("#settings", { timeout: 2500 });
    for (const [id, modal] of [
      ["btnBudget", "budgetModal"],
      ["btnUsers", "userModal"],
      ["btnCalls", "callsModal"],
      ["settings", "panel"],
    ]) {
      await page.click("#" + id, { timeout: 2500 });
      await page.waitForSelector("#" + modal, { timeout: 2000 });
      if (modal === "budgetModal") {
        assert.equal(await page.inputValue("#budgetConta"), "C1");
        await page.evaluate(() => editBudgetRecord(0));
        await page.selectOption("#budgetConta", "C2");
        await page.evaluate(() => saveBudgetRecord());
        assert.equal(db.budget[0].conta, "C2");
        assert.equal(await page.inputValue("#budgetConta"), "C1");
        await page.evaluate(() => editBudgetRecord(0));
        assert.equal(await page.inputValue("#budgetConta"), "C2");
        assert.match(await page.innerText("#budgetTable"), /C2/);
      }
      if (modal === "panel") {
        assert.equal(await page.inputValue("#reembolsoto"), me.email);
        assert.equal(await page.inputValue("#deadlineDay"), "2");
        await page.fill("#deadlineDay","5");
        await page.fill("#manualUrl","https://example.org/manual");
        await page
          .locator("fieldset")
          .filter({ has: page.locator("#bpoto") })
          .locator("summary")
          .click();
        await page.fill("#bpocc", "controle@example.org");
        await page.waitForFunction(
          () =>
            document.getElementById("feedback").textContent ===
            "Salvo automaticamente",
          null,
          { timeout: 4000 },
        );
        assert.deepEqual(db.config.bpo.cc, ["controle@example.org"]);
        assert.equal(db.config.deadlineDay,5);
        assert.equal(await page.getAttribute("#manualLink","href"),"https://example.org/manual");
        await page.fill("#bpoto", "finance@example.org;inativo@example.org");
        await page.fill("#bpobcc", "arquivo@example.org");
        await page.check("#bpoEnabled");
        await page.fill("#pagamentoto", "pagamentos@example.org");
        db.users.push({ ...db.users[0], email: "pagamentos@example.org" });

        await page
          .locator("#bpoactive label")
          .filter({ hasText: "inativo@" })
          .locator("input")
          .uncheck();
        await page.click("#closeSettings");
        await page.waitForSelector("#panel", {
          state: "hidden",
          timeout: 3500,
        });
        assert.deepEqual(db.config.bpo.disabled, ["inativo@example.org"]);
        await page.click("#settings");
        await page.fill("#bpocc", "novo@example.org");
        assert.ok(await page.isChecked("#bpoEnabled"));
        await page.fill("#bpobcc", "oculto@example.org");
        await page.click("#closeSettings");
        await page.waitForSelector("#panel", {
          state: "hidden",
          timeout: 3500,
        });
        assert.deepEqual(db.config.bpo.cc, ["novo@example.org"]);
        assert.deepEqual(db.config.bpo.bcc, ["oculto@example.org"]);
        assert.deepEqual(db.config.bpo.disabled, ["inativo@example.org"]);
        continue;
      }
      await page.evaluate(
        (m) =>
          m === "panel"
            ? document.querySelector("dialog").close()
            : closeModal(m),
        modal,
      );
    }
    const observer=await browser.newPage();
    await observer.route("**/*",handler);
    await observer.goto("http://localhost/index.html");
    await observer.fill("#loginEmail",me.email);
    await observer.fill("#loginPassword",secret);
    await observer.click("#loginForm button");
    await observer.click("#btnCalls",{timeout:3500});
    await observer.waitForSelector("#callsModal:not(.hidden)");
    for (const kind of ["pagamento", "reembolso"]) {
      await page.evaluate((k) => openModule(k), kind);
      const frame = await page
        .waitForEvent("framenavigated", {
          predicate: (f) => f.url().endsWith(kind + ".html"),
          timeout: 1500,
        })
        .catch(() =>
          page.frames().find((f) => f.url().endsWith(kind + ".html")),
        );
      await frame.waitForLoadState();
      if (kind === "pagamento") {
        assert.ok(await frame.evaluate(() => {
          qs("emergencyPayment").checked = true;
          toggleEmergencyPayment();
          const target = qs("requestDateBR");
          target.value = qs("requestDate").value;
          const rejected = target.validity.rangeUnderflow &&
            validateRequest(false).some(x => x.field === "Data real para pagamento");
          qs("emergencyPayment").checked = false;
          toggleEmergencyPayment();
          return rejected;
        }));
        assert.deepEqual(
          await frame.locator("#expClassification option").allTextContents(),
          ["", "Boleto", "Nota Fiscal", "Orçamento", "Contrato"],
        );
        assert.equal(
          await frame.evaluate(() => inferDocumentType("documento.pdf")),
          "",
        );
      }
      await frame.fill("#requestEmail", "edit@example.org", { timeout: 2500 });
      const actions = frame.locator("#sec-despesas .toolbar button");
      assert.deepEqual(await actions.allTextContents(), [
        "Importar Nota/Comprovante",
        "Adicionar Despesa",
        "Editar Despesa",
        "Excluir Despesa",
        "Duplicar Despesa",
      ]);
      assert.equal(
        await frame
          .locator("button")
          .filter({
            hasText:
              /organizar comprovantes automaticamente|tentar preencher automaticamente/i,
          })
          .count(),
        0,
      );
      const chooser = page.waitForEvent("filechooser", { timeout: 4000 });
      await actions.first().click({ timeout: 3000 });
      const picker = await chooser;
      assert.equal(picker.isMultiple(), false);
      const sample = (n) => ({
        name: n + ".xml",
        mimeType: "application/xml",
        buffer: Buffer.from("<doc>" + n + "</doc>"),
      });
      await frame.evaluate(async () => {
        const f = new File(["<doc/>"], "x.xml", { type: "application/xml" });
        await receiveFiles([f, f], "quick");
        if (expenses.length || attachments.length)
          throw Error("Importação múltipla");
      });
      await picker.setFiles(sample(9));
      await frame.waitForFunction(
        () => !pendingFiles && qs("expenseModal").classList.contains("open"),
        null,
        { timeout: 3500 },
      );
      assert.equal(
        await frame.innerText("#expenseModalTitle"),
        "Editar Despesa",
      );
      assert.ok(
        await frame.evaluate(
          () =>
            editingExpenseId === expenses[0].id &&
            editingExpenseId === attachments[0].expenseId &&
            attachments[0].name === "9.xml",
        ),
      );
      assert.ok(await frame.locator("#expComplementFiles").isVisible());
      await frame
        .locator("#expComplementFiles")
        .setInputFiles([sample(7), sample(8)]);
      await frame.waitForFunction(() => !pendingFiles);
      await frame.evaluate(() => saveExpenseFromModal());
      assert.ok(
        await frame.evaluate(
          () =>
            expenses.length === 1 &&
            attachments.length === 3 &&
            attachments.every((a) => a.expenseId === expenses[0].id),
        ),
      );
      await actions.nth(3).click({ timeout: 3000 });
      await actions.nth(1).click({ timeout: 3000 });
      {
        assert.equal(await frame.locator("#extraAttachments").count(), 0);
        assert.equal(
          await frame.locator("#expComplementFiles").isVisible(),
          false,
        );
        assert.equal(
          await frame.locator("#expComplementFiles").isDisabled(),
          true,
        );
        await frame.locator("#expFile").setInputFiles(sample(1));
        await frame.waitForFunction(() => !pendingFiles);
        assert.equal(await frame.locator("#filePreviewList>div").count(), 1);
        assert.ok(await frame.locator("#expFile").isDisabled());
        await frame.evaluate(() => saveExpenseFromModal());
        assert.equal(
          await frame
            .locator("#attachmentsList select,#attachmentsList input")
            .count(),
          0,
        );
        await actions.nth(2).click({ timeout: 3000 });
        assert.ok(await frame.locator("#expComplementFiles").isVisible());
        await frame.locator("#expComplementFiles").setInputFiles(sample(2));
      }
      await frame.waitForFunction(() => !pendingFiles);
      assert.equal(await frame.locator("#filePreviewList>div").count(), 2);
      await frame.locator("#expComplementFiles").setInputFiles(sample(1));
      await frame.waitForFunction(() => !pendingFiles);
      assert.match(await frame.innerText("#stagedFileInfo"), /já anexado/);
      await frame
        .locator("#filePreviewList input")
        .first()
        .setInputFiles(sample(3));
      await frame.waitForFunction(() => !pendingFiles);
      assert.match(await frame.innerText("#filePreviewList"), /3.xml/);
      const remove = frame.locator("#filePreviewList .danger").last();
      await remove.evaluate((x) => x.scrollIntoView({ block: "center" }));
      await frame.waitForTimeout(450);
      await remove.click({ timeout: 2500 });
      assert.equal(await frame.locator("#filePreviewList>div").count(), 1);
      await frame.evaluate(() => closeExpenseModal());
      {
        assert.equal(await frame.evaluate(() => attachments.length), 1);
        await actions.nth(3).click({ timeout: 3000 });
      }
      assert.equal(await frame.evaluate(() => attachments.length), 0);
      console.log(
        kind,
        await frame.evaluate(async () => {
          const missing = [...document.querySelectorAll("[onclick]")]
            .map((x) => x.getAttribute("onclick").match(/^([\w$]+)\(/)?.[1])
            .filter((x) => x && typeof window[x] !== "function");
          const invalid = validateRequest(false).length;
          qs("project").value = "Projeto fictício";
          const project = qs("project");
          const event = project.tagName === "SELECT" ? "change" : "input";
          const fields = ["dir", "cc", "tag", "revenueCenter", "projectAccount"].map(id => qs(id));
          const verify = (value, expected) => {
            project.value = value;
            project.dispatchEvent(new Event(event, { bubbles: true }));
            if (fields.some((field, i) => !field.readOnly || field.value !== expected[i]))
              throw new Error("Dados automáticos do projeto inválidos");
          };
          const record = budgetBase[0];
          const expected = [record.diretoria, "CC", record.tag, "CR", "C2"];
          verify(record.nome, expected);
          const second = budgetBase[1];
          verify(second.nome, [second.diretoria, "CC2", second.tag, "CR2", "C1"]);
          verify("", ["", "", "", "", ""]);
          verify(record.nome, expected);
          qs("beneficiaryName").value = "Pessoa fictícia";
          qs("beneficiaryDoc").value = "00000000000";
          qs("bankPix").value = "teste@example.org";
          qs("justification").value = "Teste";
          qs("requesterName").value = "   ";
          if (!qs("requesterName").required || !validateRequest(false).some(x => x.field==="Nome"))
            throw Error("Nome obrigatório não validado");
          qs("requesterName").value = "Fictício";
          const data = document.createElement("canvas").toDataURL();
          expenses = [
            {
              id: "x",
              description: "Exemplo",
              supplier: "Exemplo",
              supplierDoc: "00000000000",
              classification:
                moduleName === "pagamento" ? "Boleto" : "Transporte",
              approved: 25,
              valueBRL: 25,
              currency: "BRL",
              date: todayISO(),
              attachmentIds: ["a"],
            },
          ];
          attachments = [
            {
              id: "a",
              expenseId: "x",
              dataUrl: data,
              name: "teste.png",
              type: "image/png",
            },
          ];
          renderAll();
          const item=expenses[0], backup={...item};
          if(moduleName==="pagamento") item.classification="Nota Fiscal";
          item.date="2020-01-01";
          if (!validateRequest(false).some(x=>x.issue.includes("05/02/2020"))) throw Error("Prazo incorreto");
          Object.assign(item,backup);
          const draft = snapshot(),
            xml = buildXml();
          if (
            calculateTotals().aprovado !== 25 ||
            !xml.includes("Projeto fictício") ||
            !invalid
          )
            throw Error("Totais, XML ou validação");
          if (missing.length || validateRequest(false).length)
            throw Error(JSON.stringify({ missing, p: validateRequest(false) }));
          const result = await packageTicket({
            numero: "000123",
            tag: "PROJ001",
            data: "2026-01-15",
            valor: "R$ 1.250,00",
            emailSubject: "Exemplo",
            emailBody: "Teste",
          });
          if (result.name !== "000123 - PROJ001 - 15-01-2026 - R$ 1.250,00.zip")
            throw Error(result.name);
          const zip = await JSZip.loadAsync(result.blob);
          const files = Object.keys(zip.files);
          const base = result.name.slice(0,-4);
          if (files.length !== 3 || !zip.file(base+".xml")) throw Error(files.join(","));
          const xmlDoc = new DOMParser().parseFromString(xml, "application/xml");
          if (xmlDoc.querySelector("ContaProjeto, ProjectAccount")?.textContent !== "C2")
            throw Error("Conta ausente no relatório");
          const pages = async name => (await PDFLib.PDFDocument.load(await zip.file(name).async("uint8array"))).getPageCount();
          if (await pages(base+".pdf") !== 1 || await pages(base+" - Unificado.pdf") < 2)
            throw Error("Relatório ou comprovante ausente");
          const extra=await prepareProofs();
          extra.addPage([201,300]);
          extra.addPage([202,300]);
          const multiple=await JSZip.loadAsync(await buildFinalZipBlob(extra));
          const widths=async name=>(await PDFLib.PDFDocument.load(await multiple.file(name).async("uint8array"))).getPages().map(p=>Math.round(p.getWidth()));
          const proofs=await widths(base+".pdf");
          const full=await widths(base+" - Unificado.pdf");
          if(proofs.join()!=="595,201,202" || full.slice(-3).join()!==proofs.join() || full.length<=3)
            throw Error("Ordem ou conteúdo dos comprovantes: "+proofs);
          if(moduleName==="reembolso"){
            const report = qs("reportPreview").textContent;
            if (qs("sec-aprovacoes") || xml.includes("<Approvals>") || report.includes("Aprovações") ||
              !report.includes(qs("requestEmail").value) || !report.includes("Fictício"))
              throw Error("Identificação do solicitante incorreta");
          }
          return {
            missing,
            invalid,
            name: result.name,
            files: files.length,
            tag: draft.header.tag,
          };
        }),
      );
      if(kind==="reembolso"){
        const sample = await frame.evaluate(async()=>{
          const saved=expenses;
          try {
            expenses=Array.from({length:45},(_,i)=>({...saved[0],id:i?String(i):"x",description:"Despesa "+(i+1)+" "+ "descrição extensa ".repeat(4)}));
            const blob=await buildCleanReportPdfBlob();
            if ((await PDFLib.PDFDocument.load(await blob.arrayBuffer())).getPageCount()<2)
              throw Error("Relatório extenso sem paginação");
            return [...new Uint8Array(await blob.arrayBuffer())];
          } finally {expenses=saved;updateReport();}
        });
        if(process.env.DAF_PDF) fs.writeFileSync(process.env.DAF_PDF,Buffer.from(sample));
      }
      await frame.waitForFunction(
        () =>
          document.getElementById("draftStatus").textContent ===
          "Salvo automaticamente",
        null,
        { timeout: 4500 },
      );
      assert.equal(db.drafts[me.email + "|" + kind].expenses.length, 1);
      assert.equal(await frame.locator("#paymentEmailText,#sec-email").count(),0);
      const prior = db.calls.length;
      await frame.click("#send");
      const review = page.locator("dialog.callSheet[open]");
      await review.waitFor({timeout:3000});
      assert.match(await review.innerText(),/Fictício/);
      assert.match(await review.innerText(),/teste.png/);
      assert.doesNotMatch(await review.innerText(),/Orçamento|Receita: R/);
      if (process.env.DAF_REVIEW) await page.screenshot({path:process.env.DAF_REVIEW});
      await review.locator("[data-back]").click();
      assert.equal(db.calls.length,prior);
      await frame.click("#send");
      await review.locator("[data-submit]").click();
      await page.waitForSelector("dialog.sending[open]",{timeout:2000});
      await page.keyboard.press("Escape");
      assert.ok(await page.isVisible("dialog.sending[open]"));
      await page.waitForSelector("#backDone",{timeout:10000});
      await page.waitForFunction(() => !getCalls().at(-1).deliveryId, null, { timeout: 3500 });
      if (kind === "pagamento") {
        assert.match(await page.locator("#deliveryStatus").innerText(), /aceitou a confirmação/);
        assert.deepEqual(deliveries[0].destination.to, ["edit@example.org"]);
        assert.match(
          deliveries[0].subject,
          /^CHAMADO PENDENTE - Pagamento de prestador - PAGDAF\d+ - Projeto fictício - R\$/,
        );
      } else
        assert.match(
          await page.innerText("dialog[open]"),
          /Não é necessário realizar uma nova solicitação/,
        );
      assert.ok(await frame.locator("#send").isDisabled());
      assert.ok(!db.drafts[me.email + "|" + kind]);
      assert.equal(db.calls.at(-1).solicitante, "edit@example.org");
      await observer.locator('tr[data-id="'+db.calls.at(-1).id+'"]').waitFor({timeout:3200});
      await page.click("dialog[open] summary", { timeout: 2000 });
      await page.click(kind === "pagamento" ? "#backDone" : "#newDone", {
        timeout: 2000,
      });
      await page.waitForTimeout(350);
      if (kind === "reembolso")
        assert.equal(
          await page
            .frameLocator("#moduleFrame")
            .locator("#requestEmail")
            .inputValue(),
          me.email,
        );
    }
    assert.equal(db.calls.length, 2);
    await page.reload();
    await page.waitForSelector("#settings", { timeout: 2000 });
    assert.equal(await page.evaluate(() => getCalls().length), 2);
    assert.equal(deliveries.filter((m) => m.type === "bpo").length, 0);
    await page.click("#btnCalls");
    await page.waitForSelector("#callsTable tbody tr[data-id]", { timeout: 3500 });
    assert.equal(await page.locator('[data-action="Parcial"]').count(), 0);
    assert.deepEqual(await page.locator("#callsTable tbody td:nth-child(3)").allTextContents(), ["C2", "C2"]);
    await page.selectOption("#callAccount","C1");
    assert.equal(await page.locator("#callsTable tr[data-id]").count(),0);
    await page.selectOption("#callAccount","C2");
    assert.equal(await page.locator("#callsTable tr[data-id]").count(),2);
    if (process.env.DAF_CONTROL) await page.screenshot({path:process.env.DAF_CONTROL});
    const [excel]=await Promise.all([page.waitForEvent("download",{timeout:3500}),page.getByText("Exportar Excel",{exact:true}).click()]);
    assert.match(excel.suggestedFilename(),/\.xlsx$/);
    if(process.env.DAF_XLS) await excel.saveAs(process.env.DAF_XLS);
    const book=await page.evaluate(async()=>{
      const zip=await JSZip.loadAsync(await callsWorkbook(filteredCalls()));
      const xml=await zip.file("xl/worksheets/sheet1.xml").async("string");
      const sheet=new DOMParser().parseFromString(xml,"application/xml");
      return [...sheet.querySelectorAll("row")].slice(1).map(row=>[row.children[5].textContent,row.children[6].textContent]);
    });
    assert.deepEqual(book,[["25","C2"],["25","C2"]]);
    const csv = await page.evaluate(() => {
      const original = downloadText;
      let text;
      try {
        downloadText = value => { text = value; };
        exportCallsCsv();
        return text;
      } finally { downloadText = original; }
    });
    assert.match(csv, /;conta;/);
    assert.equal(csv.match(/;"C2";/g)?.length, 2);
    for (const c of db.calls.slice()) {
      const row = page.locator('tr[data-id="' + c.id + '"]');
      await row.getByRole("button", {name: "Detalhes"}).click();
      const sheet = page.locator("dialog.callSheet[open]");
      await sheet.waitFor({ timeout: 3500 });
      if (process.env.DAF_UI_PREVIEW) await page.screenshot({path:process.env.DAF_UI_PREVIEW});
      const summary = await sheet.innerText();
      for (const text of [c.numero, c.projeto, c.solicitante, "C2", "teste.png", "Pessoa fictícia", "Exemplo", "25,00"])
        assert.ok(summary.includes(text),text);
      assert.ok(!summary.includes("base64"));
      await sheet.getByRole("button", {name:"Visualizar"}).click();
      await sheet.locator("img").waitFor({timeout:2500});
      await sheet.locator('[data-decide="Recusado"]').click();
      await page.fill("#refusalNote","   ");
      await page.click(".refusal button[type=submit]");
      assert.ok(await page.isVisible("#refusalNote"));
      await page.click(".refusal button[type=button]");
      await sheet
        .getByRole("button", { name: "Aprovar", exact: true })
        .click({ timeout: 3500 });
      const approval=page.locator("dialog.approval[open]");
      assert.ok((await approval.innerText()).includes(c.numero));
      if(process.env.DAF_APPROVAL) await page.screenshot({path:process.env.DAF_APPROVAL});
      await approval.getByText("Voltar").click();
      assert.equal(c.status,"Pendente");
      await sheet.getByRole("button",{name:"Aprovar",exact:true}).click();
      await page.getByText("Confirmar aprovação",{exact:true}).click();
      await page.waitForFunction(
        (id) => getCalls().find((c) => c.id === id)?.dispatch?.bpo?.ok,
        c.id,
        { timeout: 3500 },
      );
      assert.equal(db.calls.find((x) => x.id === c.id).status, "Aprovado");
      assert.equal(await row.locator('[data-action="Aprovado"]').count(), 0);
    }
    const payments = deliveries.filter((m) => m.type === "bpo");
    assert.equal(payments.length, 2);
    for (const m of payments) {
      assert.match(m.body,/10. Solicitante: Fictício/);
      assert.match(m.subject,/^CHAMADO APROVADO - /);
      assert.match(m.body,/Conta de pagamento: C2/);
      assert.match(m.htmlBody,/cid:pmi/);
      assert.match(m.htmlBody,/gerada automaticamente/);
      assert.match(m.body,/9. Dados bancários:[^]*Conta de pagamento: C2/);
    }
    const confirmations = deliveries.filter(m=>m.type==="requester" && m.body.startsWith("Sua solicitação foi aprovada."));
    assert.equal(confirmations.length, 2);
    assert.ok(confirmations.every(m=>!m.file && m.destination.to[0]==="edit@example.org"));
    assert.ok(
      payments.every((m) => m.approved && m.file.hash && m.proofs === 1),
    );
    assert.deepEqual(
      deliveries
        .filter((m) => m.type === "approvers")
        .map((m) => m.destination.to),
      [["pagamentos@example.org"], [me.email]],
    );
    assert.deepEqual(payments[0].destination, payments[1].destination);
    assert.deepEqual(payments.find((m) => m.kind === "reembolso").destination, {
      to: ["finance@example.org"],
      cc: ["novo@example.org"],
      bcc: ["oculto@example.org"],
    });
    await page.evaluate(() => closeModal("callsModal"));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => showHome());
    await observer.close();
    const second = await chromium.launch({ channel: "chrome", headless: true });
    try {
      const other = await second.newPage();
      await other.route("**/*", handler);
      await other.goto("http://localhost/index.html");
      await other.fill("#loginEmail", me.email);
      await other.fill("#loginPassword", secret);
      await other.click("#loginForm button");
      await other.waitForSelector("#settings", { timeout: 2500 });
      assert.equal(await other.evaluate(() => getCalls().length), 2);
    } finally {
      await second.close();
    }
    const refused = structuredClone(db.calls[0]);
    Object.assign(refused, {id:crypto.randomUUID(), numero:"PAGDAF26077", status:"Pendente",
      notified:"Pendente", dispatch:{}, bpoEligible:false});
    db.calls.push(refused);
    await page.click("#btnCalls");
    await page.locator('tr[data-id="'+refused.id+'"] [data-action="Recusado"]').click({timeout:3500});
    await page.fill("#refusalNote","Favor anexar a nota fiscal correta.");
    await page.click(".refusal button[type=submit]");
    await page.waitForFunction(id=>getCalls().find(c=>c.id===id)?.notified==="Recusado",refused.id,{timeout:3500});
    const response = deliveries.at(-1);
    assert.equal(response.type,"requester");
    assert.deepEqual(response.destination.to,[refused.solicitante]);
    assert.match(response.subject,/^CHAMADO RECUSADO - /);
    assert.match(response.body,/Motivo da recusa: Favor anexar a nota fiscal correta/);
    assert.equal(deliveries.filter(m=>m.type==="bpo").length,2);
    const target=db.calls[0];
    const row='tr[data-id="'+target.id+'"]';
    assert.equal(await page.locator(row+' [data-action="Recusado"]').count(),0);
    db.users.push({role:"BPO",email:"pagador@example.org",active:true,
      defaultDiretoria:dir,hash:db.users[0].hash});
    const payer=await browser.newPage();
    await payer.route("**/*",handler);
    await payer.goto("http://localhost/index.html");
    await payer.fill("#loginEmail","pagador@example.org");
    await payer.fill("#loginPassword",secret);
    await payer.click("#loginForm button");
    await payer.click("#btnCalls",{timeout:3500});
    await payer.locator(row+' [data-action="detail"]').click({timeout:3500});
    await payer.locator('dialog.callSheet [data-decide="Recusado"]').click({timeout:3500});
    await payer.fill("#refusalNote","Valor divergente da nota.");
    await payer.click(".refusal button[type=submit]");
    await payer.waitForFunction(id=>getCalls().find(c=>c.id===id)?.notified==="Recusado pelo BPO",target.id,{timeout:3500});
    await payer.selectOption("#callStatus","Recusado pelo BPO");
    assert.equal(await payer.locator("#callsTable tbody tr[data-id]").count(),1);
    const mail=deliveries.at(-1);
    assert.match(mail.key,/^[a-z0-9-]+$/i);
    assert.equal(mail.type,"requester");
    assert.deepEqual(mail.destination.to,[target.solicitante]);
    assert.match(mail.subject,/^CHAMADO RECUSADO PELO BPO - /);
    for(const text of [mail.body,mail.htmlBody]){
      assert.match(text,/Após a aprovação do chamado/);
      assert.match(text,/setor responsável pelo pagamento/);
      assert.match(text,/Motivo informado pelo BPO: Valor divergente da nota/);
    }
    assert.equal(deliveries.filter(m=>m.type==="bpo").length,2);
    await payer.close();
    await page.locator('tr[data-id="'+refused.id+'"] [data-action="redo"]').click({timeout:4000});
    await page.waitForFunction(numero=>document.getElementById("moduleFrame").contentWindow.originNumber===numero,
      refused.numero,{timeout:5000});
    const reopened = page.frameLocator("#moduleFrame");
    assert.equal(await reopened.locator("#requestEmail").inputValue(),refused.solicitante);
    assert.equal(await reopened.locator("#requesterName").inputValue(),refused.draft.header.requesterName);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
