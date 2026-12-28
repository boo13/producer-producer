// A recipient gets only public links chosen by the sender, never Saved or account state.
async page => {
    const origin = 'http://localhost:8080';
    const fixtures = [
        [56147, 'Hearst Magazines', 'Supervising Producer', 'New York', 'NY', 101000, 122000],
        [56660, 'The Atlantic', 'Art Director', 'New York', 'NY', 85000, 115000],
        [56458, 'Nexstar Media Group', 'Producer I, News', 'Knoxville', 'TN', null, null, 'REQ-43920'],
        [56457, 'Nexstar Media Group', 'Producer I, News', 'Knoxville', 'TN', null, null, 'REQ-43916'],
        [56340, 'Patagonia', 'Film Producer, Fixed-Term', 'Ventura', 'CA', 94500, 100000],
        [56303, 'Netflix', 'Executive Producer, Narrative and New Experiences', 'Los Angeles', 'CA', 350000, 700000],
        [54870, 'NPR', 'Senior Producer, Newscast Evenings', 'Washington', 'DC', 127500, 149000],
        [52964, 'Scopely', 'Producer', 'Culver City', 'CA', 91300, 150000],
    ];
    const jobs = fixtures.map(([id, company_name, title, city, state, salary_min, salary_max, external_id]) => ({
        id, company_name, title, city, state, country: 'US', salary_min, salary_max, external_id,
        source: external_id ? 'workday' : 'greenhouse', is_active: true, is_remote: id === 56303 || id === 56340,
        filter_status: state === 'NY' ? 'pass' : 'exception', first_seen: new Date().toISOString(), score: 80,
        description: 'Produce a weekly show and coordinate interviews.',
        url: external_id ? 'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/Knoxville/Producer_' + external_id :
            'https://example.invalid/jobs/' + id,
    }));
    Object.assign(jobs.find(job => job.id === 54870), {
        posted_date: '2026-12-10T21:32:38Z',
        description: 'Application Deadline: Sunday, January 3rd at 11:59pm ET.\n' +
            'The standard work schedule for this opportunity is Monday through Friday from 2 pm ET - 10 pm ET.\n' +
            'On-site: This is an on-site role based in Washington, DC.',
    });
    Object.assign(jobs.find(job => job.id === 56303), {
        city: null, state: null, source: 'workday', location_raw: 'Remote, United States; Los Angeles, CA, United States',
    });
    jobs.find(job => job.id === 56340).location_raw = 'Ventura, CA, US';
    jobs.find(job => job.id === 56303).description =
        'Los Angeles metro area preferred\nRemote OK with regular travel to LA';
    jobs.find(job => job.id === 56340).description =
        'Duration: Fixed-Term of 6 Months\n' +
        'This position is Remote, allowing employees to work from a designated home office in an approved location within the United States. ' +
        'Occasional travel to our Ventura office or other domestic locations may be required.';
    jobs.find(job => job.id === 52964).closing_date = '2099-01-08';
    page.setDefaultTimeout(5000);
    const host='https://producer-producer.com';
    const previews = 'https://api2.producer-producer.com/jobs/';
    const ids=jobs.map(j=>j.id);
    const skipped=[901,902,903,904,905];
    const held=[...ids,...skipped];
    const extra=[
        {...jobs[0],id:901,is_active:false,title:'Closed opening'},
        {...jobs[0],id:902,filter_status:'fail',title:'Filtered opening'},
        {...jobs[0],id:903,closing_at:'2025-01-01T00:00:00Z',title:'Expired opening'},
        {...jobs[0],id:904,closing_date:'2025-01-01',title:'Past date'},
        {...jobs[0],id:905,in_current_feed:false,title:'Older saved role'},
    ];
    const available=[...jobs,...extra];
    const check=(yes,msg)=>{if(!yes)throw Error(msg);};
    const requests=[],errors=[],unexpected=[],tested=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url()),path=url.pathname;
        const fulfill=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, OPTIONS'},body:JSON.stringify(data)});
        if(req.method()==='OPTIONS')return fulfill({});
        if (url.origin === host) {
            const response = await route.fetch({ url: origin + path + url.search, maxRedirects: 0 });
            return route.fulfill({ response });
        }
        if (url.hostname === 'fonts.googleapis.com') return route.abort();
        if(!['api.producer-producer.com','producer-producer-api.fly.dev','api2.producer-producer.com'].includes(url.hostname)){
            unexpected.push(url.href);return route.abort();
        }
        if(req.method()!=='GET'){unexpected.push(req.method()+' '+url.href);return route.abort();}
        requests.push(path+url.search);
        if(path==='/health')return fulfill({status:'ok'});
        if(path==='/opportunities/feed'){
            if(url.searchParams.get('window')==='older')return fulfill([]);
            if(url.searchParams.get('filter_status')==='exception')return fulfill(jobs.filter(j=>j.filter_status==='exception'));
            return fulfill(jobs.filter(j=>j.filter_status==='pass'));
        }
        if(/^\/opportunities\/\d+$/.test(path)){
            const job=available.find(j=>j.id===Number(path.split('/').pop()));
            return job?fulfill(job):fulfill({},404);
        }
        if(path==='/users/me/config')return fulfill({user_id:'synthetic-private',locations:['Washington, DC']});
        if(path==='/users/me/opportunities/statuses')return fulfill(Object.fromEntries(held.map(id=>[id,'todo'])));
        if(path==='/users/me/opportunities')return fulfill(available.map(job=>({id:job.id+100000,opportunity_id:job.id,opportunity:job.id===905?{...job,in_current_feed:undefined}:job,
            in_current_feed:job.in_current_feed,status:'todo',score:91,user_id:'synthetic-private',ignore_reason:'private-status-only'})));
        unexpected.push(url.href);return route.abort();
    });
    await page.addInitScript(({ids})=>{
        window.shared=[];window.copied=[];window.shareMode='normal';
        window.blockCopy=false;
        const params=new URLSearchParams(location.search);
        if(params.has('seed')){
            const seed=params.get('seed');
            localStorage.clear();
            localStorage.setItem('pp_guest_savedIds',JSON.stringify(seed==='one'?ids.slice(0,1):seed==='none'?[]:ids));
            localStorage.setItem('pp_guest_city','Private City');
            if(seed==='signed'){
                localStorage.setItem('pp_auth_token','synthetic-private-token');
                localStorage.setItem('pp_user_data',JSON.stringify({id:'synthetic-private',email:'private@example.invalid'}));
            }
        }
        const mock=(name,value)=>Object.defineProperty(navigator,name,{value,configurable:true});
        mock('canShare',()=>window.shareMode!=='unsupported');
        mock('share',async data=>{
            window.shared.push(data);
            if(window.shareMode==='cancel')throw new DOMException('Canceled','AbortError');
            if(window.shareMode==='blocked')throw new DOMException('Unavailable','NotAllowedError');
        });
        mock('clipboard',{writeText:async text=>{
            if(window.blockCopy)throw Error('Denied');
            window.copied.push(text);
        }});
    },{ids:held});
    const clickStatus=async key=>page.locator('[data-status="'+key+'"]:visible').click();
    const trigger=page.locator('.pp-share-saved');
    const dialog=page.locator('#share-jobs');
    const inputs=page.locator('#share-choices input');
    const labels=page.locator('#share-choices label');
    const submit=page.locator('#share-submit');
    const one=page.locator('#share-one');
    const fallback=page.locator('#share-copy');
    const close=page.locator('#share-jobs .settings-close');
    let cycle=0;
    const ready=async seed=>{
        await page.goto(host+'/?seed='+seed+'&iteration='+ (++cycle)+'&sort=pay&min_score=10#private-account',{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>document.querySelector('#refresh-btn')?.disabled===false&&!!document.querySelector('.pp-card')).catch(async e=>{throw Error('Ready '+seed+' '+JSON.stringify({errors,unexpected,requests,text:(await page.locator('body').innerText()).slice(0,180)})+' '+e.message);});
        check(await trigger.count()===0,'Shared control on default board');
        await page.evaluate(()=>{ window.copied=[];window.shared=[];window.shareMode='normal';window.blockCopy=false; });
        await clickStatus('saved');
    };
    const state=()=>page.evaluate(()=>({shared:window.shared,copied:window.copied,focus:document.activeElement?.id||document.activeElement?.className||document.activeElement?.tagName,active:document.activeElement?.type,source:location.href,storage:localStorage.getItem('pp_guest_savedIds')}));
    const checkPrivate=data=>{
        const blob=JSON.stringify(data);
        check(!/private|example\.invalid|token|score|status|account|seed|savedIds|\b(todo|saved|applied|passed)\b|#|\?/.test(blob),'Private context disclosed '+blob);
    };
    const choose=async name => labels.filter({ hasText: name }).click();
    const open=async()=>{
        check(await trigger.count()===1,'Expected just one control');
        await trigger.click();
        await dialog.waitFor({state:'visible'});
        check(await inputs.count()===8,'Closed, filtered, expired or out-of-feed row in picker');
        check(!(await labels.allTextContents()).some(text=>text.includes('Older saved role')),'Old role in shortlist');
        check(await inputs.evaluateAll(nodes=>nodes.every(n=>!n.checked)),'Preselected jobs');
        check(await submit.isDisabled() && await one.isHidden(),'Enabled before choosing two');
        check((await state()).active==='checkbox','Initial focus outside the picker');
        check(await page.getByRole('dialog',{name:'Share jobs'}).count()===1,'Missing named dialog');
        check(await page.getByRole('checkbox',{name:/REQ-43916/}).count()===1,'Missing requisition 43916');
        check(await page.getByRole('checkbox',{name:/Closes Jan 3, 2027 at 11:59 PM ET/}).count()===1,'Missing employer cutoff');
        check(await page.getByRole('checkbox',{name:/Closes Jan 8, 2099/}).count()===1,'Missing structured cutoff');
        check(await page.getByRole('checkbox',{name:/REQ-43920/}).count()===1,'Missing requisition 43920');
        check(!(await labels.allTextContents()).some(t=>/not listed/i.test(t)),'Unhelpful pay placeholder in picker');
        await page.evaluate(()=>document.fonts.ready);
        const dims=await dialog.evaluate(el=>{
            const rect=el.getBoundingClientRect(),items=el.querySelector('#share-choices'),button=el.querySelector('#share-submit').getBoundingClientRect();
            return {width:Math.round(rect.width),height:Math.round(rect.height),overflow:el.scrollWidth>el.clientWidth||items.scrollWidth>items.clientWidth,contained:rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight,
                first:el.querySelector('label').getBoundingClientRect().height,buttonVisible:button.bottom<=innerHeight,control:button.height};
        });
        check(!dims.overflow&&dims.contained&&dims.first>=44&&dims.control>=40,'Bad geometry '+JSON.stringify(dims));
        return dims;
    };
    const viewports = [[320,568,'all'], [390,844,'all'], [768,820,'all'], [1440,900,'signed']];
    for(const [width,height,seed] of viewports){
        await page.setViewportSize({width,height});
        await ready(seed);
        await trigger.waitFor({state:'visible'});
        await page.waitForFunction(()=>document.querySelectorAll('.pp-card-wrap').length===13).catch(async e=>{throw Error('Saved '+seed+' '+JSON.stringify({errors,unexpected,requests,count:await page.locator('.pp-card-wrap').count()})+' '+e.message);});
        const n=requests.length;
        const prior=await state();
        const geometry=await open();

        await page.keyboard.press('Space');
        check(await submit.isDisabled(),'One opening allowed');
        await page.keyboard.press('Tab');await page.keyboard.press('Space');
        check(await submit.isEnabled(),'Two selected did not enable sharing');
        await inputs.nth(2).check();await inputs.nth(3).check();await inputs.nth(4).check();
        check(await inputs.nth(5).isDisabled(),'More than five accepted');
        check((await page.textContent('#share-count'))==='5 selected','Wrong selected count');
        await inputs.nth(4).uncheck();
        check(await inputs.nth(5).isEnabled(),'Deselection did not release room');
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        check((await state()).focus.includes('pp-share-saved'),'Focus not restored after Escape');
        await open();
        await choose('Netflix');await choose('NPR');await choose('Patagonia');

        const single = host+'/jobs/shortlist/#jobs=56303,54870,56340';
        check(await one.isVisible() && await one.isEnabled(),'Single link missing');
        const awaitHeight=await page.evaluate(()=>innerHeight);
        const actions = await dialog.locator('.filter-footer button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
        check(actions.every(rect=>rect.height>=44 && rect.width>=44 && rect.bottom<=awaitHeight),'Clipped share action');
        check(actions[0].right<=actions[1].left,'Share controls overlapped');
        await page.evaluate(()=>window.shareMode='cancel');
        await one.click();
        const draft=(await state()).shared.at(-1);
        check(draft.url===single && draft.text.split('\n').length===3,'Wrong native shortlist');
        checkPrivate(draft.text);
        check(draft.text.includes('Closes Jan 3, 2027 at 11:59 PM ET'),'Deadline missing from message');
        check(['Regular travel to LA', 'On-site', 'Mon–Fri 2 pm–10 pm ET', '6 months',
            'Occasional travel may be required'].every(term => draft.text.includes(term)), 'Single link lost a work condition');
        check(!draft.text.includes('https://'), 'Single link repeated the URLs');
        check((await state()).copied.length===0 && await dialog.isVisible(),'Cancellation copied or closed the picker');
        await page.evaluate(()=>window.shareMode='unsupported');
        await one.click();
        await page.waitForFunction(()=>document.querySelector('#share-count').textContent==='Link copied');
        check((await state()).copied.at(-1)===single,'Single link leaked other fields');
        await page.evaluate(()=>window.blockCopy=true);
        await one.click();
        await fallback.waitFor({state:'visible'});
        check(await fallback.inputValue()===single && await fallback.evaluate(el=>el.selectionEnd===el.value.length),'Bad single link fallback');
        await page.keyboard.press('Escape');
        check(await fallback.isHidden() && (await state()).focus==='share-one','Lost focus from manual shortlist');
        await page.evaluate(()=>{window.blockCopy=false;window.copied=[];window.shareMode='cancel';});
        await submit.click();
        check(await dialog.isVisible()&&(await state()).copied.length===0,'Cancellation '+width+' '+JSON.stringify(await state()));
        await page.evaluate(()=>window.shareMode='blocked');
        await submit.click();
        await page.waitForFunction(()=>document.querySelector('#share-count').textContent==='Links copied');
        const copied=(await state()).copied.at(-1);
        checkPrivate(copied);
        check(draft.text === copied.split('\n\n').map(block => block.split('\n')[0]).join('\n'),
            'Single and separate links described the roles differently');
        const [netflix, npr, patagonia] = copied.split('\n\n');
        check(netflix.includes('Remote · Regular travel to LA (metro area preferred)') &&
            !netflix.includes('Los Angeles, CA'), 'Missing travel preference ' + netflix);
        check(npr.includes('Washington, DC · On-site · Mon–Fri 2 pm–10 pm ET') &&
            npr.includes('Closes Jan 3, 2027 at 11:59 PM ET'), 'Missing schedule or deadline ' + npr);
        check(patagonia.includes('6 months · Occasional travel may be required') &&
            patagonia.includes('$94.5k–$100k'), 'Missing term or pay ' + patagonia);
        const expected=[56303,54870,56340].map(id=>previews+id);
        check(copied.split('\n').filter(x=>x.startsWith('https://')).join('|')===expected.join('|'),'Wrong order or wrong links '+copied);
        await page.evaluate(()=>window.blockCopy=true);
        await submit.click();await fallback.waitFor({state:'visible'});
        check(await fallback.evaluate(el=>el.readOnly&&el.selectionStart===0&&el.selectionEnd===el.value.length),'Text not selected');
        check((await state()).focus==='share-copy','Manual copy field not focused');
        await page.keyboard.press('Escape');
        check(await fallback.isHidden()&&(await state()).focus==='share-submit','Escape did not return to Share jobs');
        await page.evaluate(()=>{window.shareMode='normal';window.blockCopy=false;});
        await submit.click();await dialog.waitFor({state:'hidden'});
        const after=await state();
        checkPrivate(after.shared.at(-1));
        check(after.shared.at(-1).text===copied,'Native and clipboard messages differ');
        check(after.storage===prior.storage&&after.source===prior.source,'Selection modified account state or page URL');
        check(requests.length===n,'Picker triggered extra API reads or writes '+requests.slice(n));
        await open();
        await choose('NPR');await choose('Netflix');
        await close.click();await dialog.waitFor({state:'hidden'});
        check(await trigger.count()===1,'Duplicate trigger');
        await clickStatus('applied');check(await trigger.count()===0,'Control on Applied');
        await clickStatus('passed');check(await trigger.count()===0,'Control on Passed');
        await clickStatus('all');check(await trigger.count()===0,'Control on All jobs');
        await page.locator('.listing-search:visible').fill('Producer');
        await page.keyboard.press('Enter');
        await page.locator('.pp-search-link:visible').waitFor();
        check(await page.locator('.pp-search-link:visible').getAttribute('href')===host+'/?min_score=10&sort=pay&q=Producer','Custom public search changed');
        tested.push({width,seed,geometry,extraRequestsWhileSharing:0});
    }
    await page.setViewportSize({width:320,height:640});
    await ready('one');
    await page.waitForFunction(()=>document.querySelectorAll('#m-feed .pp-card-wrap').length===1);
    check(await trigger.count()===0,'Trigger with only one saved job');
    await ready('all');await trigger.waitFor({state:'visible'});
    await open();await choose('NPR');await choose('Netflix');
    await page.evaluate(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:undefined});Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});});
    await submit.click();await fallback.waitFor({state:'visible'});
    check((await fallback.inputValue()).includes(previews+54870),'Missing no-API fallback');
    await page.keyboard.press('Escape');await page.keyboard.press('Escape');
    check(await dialog.isHidden(),'Escape failed to close picker');
    await page.goto(host+'/?job=54870&seed=none');
    await page.locator('#m-feed .pp-job-link').waitFor();
    check(await page.locator('#m-feed .pp-job-link').getAttribute('href')===previews+54870,'Single share link changed');
    check(await trigger.count()===0,'Control on shared job');
    await page.goBack();await page.waitForFunction(()=>!!document.querySelector('#m-feed .pp-card'));
    check(await dialog.isHidden(),'Back reopened old dialog');
    check(errors.length===0,'Page errors '+errors.join('; '));
    check(unexpected.length===0,'Unexpected traffic '+unexpected.join('; '));
    return {tested,fixture:jobs.length,skipped:skipped.length,errors,unexpected,checks:'explicit subset, five-item cap, keyboard, Escape, no widget leakage, share cancel, clipboard, no-API fallback, account-state isolation, no extra reads, shared-job URL and Back'};
}
