# Share a job order

[Try a podcast order on your own jobs](https://producer-producer.com/#order=3.podcast.work.titles.soon.marketing)

Open the link while signed out. **See why jobs move** shows the job title or a short passage from the posting behind a move. You can change the draft before you apply it. Closing the preview leaves your sort and saved preference alone.

To make one from scratch, open **Sort** and choose **My order**. On a phone, open **Filters** first. The option appears on the complete, signed-out list. Clear a text search or close a shared job to get back there.

## An example for an audio producer

Choose Podcast, put marketing and sales titles later, and open **Priorities & layout**. Try titles first and earlier deadlines. A producer role that explicitly assigns editing a show can come forward even when its title omits the format. To see jobs that mention prior experience, broaden **What counts**. The broadest setting includes category matches such as an employer listing podcasts among several channels.

The preview uses the current city, filters and available jobs. Every job stays. A first choice takes priority over a conflicting title. Earlier deadlines move up inside each group, using only published closing dates in the next 14 days. Jobs tied on these choices keep their recommended order.

## Applying and sharing

**Apply order** changes this tab. **Undo** brings back the previous order. To make an order your default, choose **Remember on this browser**. Leave that off on a shared device.

You can try a shared order and keep editing it in this tab. Reload to get your saved order back. Resetting a temporary order leaves your saved choice alone. To remove the saved choice, open that order and select **Reset order**. If you change your saved choice in a second tab, an older preview won’t overwrite it.

Open **Share this order** to copy or send your current draft, even before applying. It encodes only the selected choices. Recipients get their own preview with their own results. A friend can close it, change a priority, apply it or send a different version back. Counts and positions can differ. Use the individual job's Share button instead to send a particular opening.

## Editing a view with ChatGPT

[Open the phone and desktop guide](https://producer-producer.com/views/) or [read the tool contract](site-tools.md). **Priorities & layout** includes groups, evidence, dates, listed pay, compact rows and match explanations. **Shortcuts & links** opens saved views and local shortcuts. You can preview a view directly from a supported job’s expanded details.

## Release checks

- Run `node --test tests/reader-order.test.js` for the rule codes, membership, ties and evidence examples. These examples check behavior. They do not measure whether producers like the results.
- Run the browser tests using `bash tests/run-browser-tests.sh`. The evidence and journey tests cover the actual board, an incomplete feed, a different sort, storage refusal, narrow phones, older links and private filters.
- On the published site, open the example in a fresh guest tab and verify that applying, editing and undoing never add a feed request. A fresh preview should remain unsaved.
- If the feature is removed, revert its static release, including HTML asset versions. Existing rule links then open the regular board. No account or feed migration is needed.
